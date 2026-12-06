// A zero-dependency reader for the binary glTF 2.0 container (GLB), so the floating-island and
// debris models reach Zorza's buildMesh without any loader library. It parses the JSON chunk and
// the BIN chunk into raw vertex streams with every node world transform baked in, plus the one
// PBR material record and the base-colour image bytes each space asset carries. Only the subset
// the assets use is honoured: triangle primitives, POSITION/NORMAL/TEXCOORD_0, FLOAT or integer
// accessors (packed or interleaved), node TRS or matrix, and bufferView or data-URI images.

import { Matrix4, Quaternion, Vector3 } from '../geometry/index.ts';

/** One triangle primitive as raw float streams, with the node world transform already baked in. */
export interface GlbStreams {
  positions: Float32Array;
  normals: Float32Array;
  /** TEXCOORD_0 when the primitive has it, otherwise null. */
  uvs: Float32Array | null;
  indices: Uint32Array;
}

/** The pbrMetallicRoughness record of the primitive's material. glTF colours are linear. */
export interface GlbMaterial {
  color: [number, number, number, number];
  roughness: number;
  metallic: number;
  emissive: [number, number, number] | null;
  alphaMode: 'opaque' | 'mask' | 'blend';
  alphaCutoff: number;
  doubleSided: boolean;
}

/** The sRGB base-colour image, kept as encoded bytes for the browser to decode. */
export interface GlbImage {
  bytes: Uint8Array<ArrayBuffer>;
  mime: string;
}

export interface GlbAsset {
  streams: GlbStreams;
  material: GlbMaterial;
  image: GlbImage | null;
}

const CHUNK_JSON = 0x4e4f534a;
const CHUNK_BIN = 0x004e4942;
const FLOAT = 5126;
const USHORT = 5123;
const UINT = 5125;

interface Accessor {
  bufferView?: number;
  byteOffset?: number;
  componentType: number;
  normalized?: boolean;
  count: number;
  type: string;
}

interface BufferView {
  byteOffset?: number;
  byteLength: number;
  byteStride?: number;
}

interface Primitive {
  attributes: Record<string, number>;
  indices?: number;
  material?: number;
  mode?: number;
}

interface Gltf {
  scenes?: { nodes?: number[] }[];
  scene?: number;
  nodes?: { mesh?: number; matrix?: number[]; translation?: number[]; rotation?: number[]; scale?: number[]; children?: number[] }[];
  meshes?: { primitives?: Primitive[] }[];
  materials?: {
    pbrMetallicRoughness?: {
      baseColorFactor?: number[];
      metallicFactor?: number;
      roughnessFactor?: number;
      baseColorTexture?: { index: number };
    };
    emissiveFactor?: number[];
    alphaMode?: string;
    alphaCutoff?: number;
    doubleSided?: boolean;
  }[];
  textures?: { source?: number }[];
  images?: { bufferView?: number; mimeType?: string; uri?: string }[];
  accessors?: Accessor[];
  bufferViews?: BufferView[];
}

/** Reads one GLB file and returns its single triangle primitive, material and image. */
export async function readGlb(url: string): Promise<GlbAsset> {
  const buffer = await (await fetch(url)).arrayBuffer();
  return readGlbBytes(buffer);
}

/** Parses an already-fetched GLB buffer; the space assets keep their images in the BIN chunk. */
export function readGlbBytes(buffer: ArrayBuffer): GlbAsset {
  const view = new DataView(buffer);
  if (buffer.byteLength < 12 || view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2) {
    throw new Error('Not a glTF 2.0 binary file');
  }
  let json: Gltf | undefined;
  let bin: ArrayBuffer | undefined;
  for (let offset = 12; offset + 8 <= buffer.byteLength;) {
    const length = view.getUint32(offset, true);
    const type = view.getUint32(offset + 4, true);
    const data = offset + 8;
    if (type === CHUNK_JSON) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, data, length)));
    else if (type === CHUNK_BIN) bin = buffer.slice(data, data + length);
    offset = data + length + ((4 - (length % 4)) % 4);
  }
  if (!json) throw new Error('The GLB has no JSON chunk');

  const primitive = json.meshes?.[0]?.primitives?.[0];
  if (!primitive || primitive.mode !== undefined && primitive.mode !== 4) {
    throw new Error('Expected one textured mesh in the space asset');
  }
  const meshCount = json.meshes?.reduce((sum, mesh) => sum + (mesh.primitives?.length ?? 0), 0) ?? 0;
  if (meshCount !== 1) throw new Error('Expected one textured mesh in the space asset');

  const streams = bakePrimitiveStreams(json, bin, primitive);
  const materialRecord = json.materials?.[primitive.material ?? 0];
  if (!materialRecord) throw new Error('The space asset primitive has no material');
  const pbr = materialRecord.pbrMetallicRoughness ?? {};
  const material: GlbMaterial = {
    color: (pbr.baseColorFactor ?? [1, 1, 1, 1]) as [number, number, number, number],
    roughness: pbr.roughnessFactor ?? 1,
    metallic: pbr.metallicFactor ?? 0,
    emissive: (materialRecord.emissiveFactor as [number, number, number] | undefined) ?? null,
    alphaMode: materialRecord.alphaMode === 'MASK' ? 'mask' : materialRecord.alphaMode === 'BLEND' ? 'blend' : 'opaque',
    alphaCutoff: materialRecord.alphaCutoff ?? 0.5,
    doubleSided: materialRecord.doubleSided === true,
  };

  let image: GlbImage | null = null;
  const textureIndex = pbr.baseColorTexture?.index;
  if (textureIndex !== undefined) {
    const imageRecord = json.images?.[json.textures?.[textureIndex]?.source ?? 0];
    if (imageRecord) image = readImage(json, bin, imageRecord);
  }
  return { streams, material, image };
}

function bakePrimitiveStreams(gltf: Gltf, bin: ArrayBuffer | undefined, primitive: Primitive): GlbStreams {
  const positionAccessor = gltf.accessors?.[primitive.attributes.POSITION ?? 0];
  if (!positionAccessor || !bin) throw new Error('The space asset has no position data');
  const count = positionAccessor.count;
  const positions = readAccessor(gltf, bin, positionAccessor, 3) as Float32Array;
  const normals = primitive.attributes.NORMAL !== undefined
    ? readAccessor(gltf, bin, gltf.accessors![primitive.attributes.NORMAL], 3) as Float32Array
    : computeVertexNormals(positions, primitive.indices !== undefined
      ? readAccessor(gltf, bin, gltf.accessors![primitive.indices], 3) as Uint32Array
      : Uint32Array.from({ length: count }, (_, i) => i));
  const uvs = primitive.attributes.TEXCOORD_0 !== undefined
    ? readAccessor(gltf, bin, gltf.accessors![primitive.attributes.TEXCOORD_0], 2) as Float32Array
    : null;
  const indices = primitive.indices !== undefined
    ? readAccessor(gltf, bin, gltf.accessors![primitive.indices], 1) as Uint32Array
    : Uint32Array.from({ length: count }, (_, i) => i);

  // Bake every node world transform into the streams, normals through the inverse-transpose.
  const scene = gltf.scene ?? 0;
  const roots = gltf.scenes?.[scene]?.nodes ?? [];
  let found = false;
  const visit = (nodeIndex: number, parent: Matrix4): void => {
    const node = gltf.nodes?.[nodeIndex];
    if (!node) return;
    const local = node.matrix
      ? new Matrix4().fromArray(node.matrix)
      : new Matrix4().compose(
        new Vector3().fromArray(node.translation ?? [0, 0, 0]),
        new Quaternion(...(node.rotation ?? [0, 0, 0, 1]) as [number, number, number, number]),
        new Vector3().fromArray(node.scale ?? [1, 1, 1]),
      );
    const nodeWorld = new Matrix4().multiplyMatrices(parent, local);
    if (node.mesh !== undefined) {
      found = true;
      bakeTransform(positions, normals, nodeWorld);
    }
    for (const child of node.children ?? []) visit(child, nodeWorld);
  };
  for (const root of roots) visit(root, new Matrix4());
  if (!found) throw new Error('The space asset scene holds no mesh node');
  return { positions, normals, uvs, indices };
}

/** Point-transform positions and direction-transform normals by a column-major world matrix. */
function bakeTransform(positions: Float32Array, normals: Float32Array, world: Matrix4): void {
  const w = world.elements;
  const normal = world.clone().invert().elements;
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    positions[i] = w[0] * x + w[4] * y + w[8] * z + w[12];
    positions[i + 1] = w[1] * x + w[5] * y + w[9] * z + w[13];
    positions[i + 2] = w[2] * x + w[6] * y + w[10] * z + w[14];
    const nx = normals[i], ny = normals[i + 1], nz = normals[i + 2];
    // The transposed inverse applies as fixed component rows 0, 4 and 8 of the inverse.
    const tx = normal[0] * nx + normal[1] * ny + normal[2] * nz;
    const ty = normal[4] * nx + normal[5] * ny + normal[6] * nz;
    const tz = normal[8] * nx + normal[9] * ny + normal[10] * nz;
    const length = Math.hypot(tx, ty, tz) || 1;
    normals[i] = tx / length;
    normals[i + 1] = ty / length;
    normals[i + 2] = tz / length;
  }
}

/** Area-weighted face normals accumulated per vertex, then normalised, as three's computeVertexNormals. */
function computeVertexNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const a = indices[i] * 3, b = indices[i + 1] * 3, c = indices[i + 2] * 3;
    const e1x = positions[b] - positions[a], e1y = positions[b + 1] - positions[a + 1], e1z = positions[b + 2] - positions[a + 2];
    const e2x = positions[c] - positions[a], e2y = positions[c + 1] - positions[a + 1], e2z = positions[c + 2] - positions[a + 2];
    const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x;
    normals[a] += nx; normals[a + 1] += ny; normals[a + 2] += nz;
    normals[b] += nx; normals[b + 1] += ny; normals[b + 2] += nz;
    normals[c] += nx; normals[c + 1] += ny; normals[c + 2] += nz;
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= length;
    normals[i + 1] /= length;
    normals[i + 2] /= length;
  }
  return normals;
}

function readAccessor(gltf: Gltf, bin: ArrayBuffer, accessor: Accessor, components: number): Float32Array | Uint32Array {
  const bufferView = gltf.bufferViews?.[accessor.bufferView ?? 0];
  if (!bufferView) throw new Error('The accessor has no buffer view');
  const start = (bufferView.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
  const typeSize = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[accessor.type] ?? components;
  if (typeSize !== components) throw new Error(`Unexpected accessor type ${accessor.type}`);
  const elementBytes = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }[accessor.componentType] ?? 4;
  const stride = bufferView.byteStride || elementBytes * typeSize;
  const integer = (accessor.componentType === USHORT || accessor.componentType === UINT) && !accessor.normalized;
  const out = integer ? new Uint32Array(accessor.count * typeSize) : new Float32Array(accessor.count * typeSize);
  const divisor = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535, 5125: 2147483647, 5126: 1 }[accessor.componentType] ?? 1;
  const data = new DataView(bin);
  for (let i = 0; i < accessor.count; i++) {
    for (let j = 0; j < typeSize; j++) {
      const at = start + i * stride + j * elementBytes;
      let value: number;
      switch (accessor.componentType) {
        case FLOAT: value = data.getFloat32(at, true); break;
        case USHORT: value = data.getUint16(at, true); break;
        case UINT: value = data.getUint32(at, true); break;
        case 5121: value = data.getUint8(at); break;
        case 5122: value = data.getInt16(at, true); break;
        case 5120: value = data.getInt8(at); break;
        default: throw new Error(`Unsupported component type ${accessor.componentType}`);
      }
      (out as Float32Array | Uint32Array)[i * typeSize + j] = accessor.normalized && !integer ? value / divisor : value;
    }
  }
  return out;
}

function readImage(gltf: Gltf, bin: ArrayBuffer | undefined, image: NonNullable<Gltf['images']>[number]): GlbImage {
  const mime = image.mimeType ?? 'image/png';
  if (image.bufferView !== undefined && bin) {
    const bufferView = gltf.bufferViews?.[image.bufferView];
    if (!bufferView) throw new Error('The image has no buffer view');
    const start = bufferView.byteOffset ?? 0;
    return { bytes: new Uint8Array(bin.slice(start, start + bufferView.byteLength)), mime };
  }
  throw new Error('The space asset image uses a data URI, which the reader does not fetch');
}