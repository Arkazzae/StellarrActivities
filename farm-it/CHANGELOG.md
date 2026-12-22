# Changelog

## 0.2.1

- Updated Zorza.js to 0.7.1. Textures load in Stellarr's default frame. Resizing the field keeps the fence, and reused drones and regrowing plants stay visible.
- Campaign saves reach Stellarr one at a time. The game warns about conflicts, read errors and saves over the size limit. The sandbox keeps your campaign settings.
- The corrected examples regrow hay after tilling and harvest cacti in whole rows. To use the fixes in your own save, choose the template again in the editor. Keep a copy of your code changes first.
- The editor responds to indentation right away. "Krok" (Step) uses your latest code changes. Removed drones finish their work and release `wait_for()`.
- Swapping an order changes the required amounts. The last player can finish the current order. The next one appears when at least two people are in the campaign again.

## 0.2.0

- The voice channel is now an archipelago: everyone plays on their own island and in their own campaign, the other islands float nearby and can be visited live, and shared orders pay everyone who contributed their crops back plus half as much again. The shared farm run by the host (seats, drones assigned to places, action commands) is gone.
- The menu shows the campaign with a ladder of island sizes and the next goal. A new campaign asks before overwriting a save, the sandbox is a separate option, and in a voice channel the archipelago appears below the menu.
- Continuing a campaign reads the latest save, leaving the game (Esc, P, menu) saves progress, autosave counts real time, and the 3×3 reset in the sandbox tools no longer deletes the campaign.
- The camera and dock take up the editor's space only while the editor is open. The campaign goal in the top left corner has its background again.
- Drones can share a tile again (the block was needed only for the old shared farm).
- New artwork: a 16:9 cover with the island, a drone and the archipelago in the background, a square icon with just the farm and a sprout (the manifest used to show a 1200×400 logo banner), and a logo with a space in "Farm it!" and a drone in place of the dot on the "i".

## 0.1.0

- First port of Farm it! to Stellarr Activities: the 3D renderer runs entirely on Zorza.js (WebGPU), the interface is plain JavaScript, and the game connects to the Stellarr SDK, with a solo campaign and showcase and a shared farm in a voice channel.
