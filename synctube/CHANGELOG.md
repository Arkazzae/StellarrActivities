# SyncTube changelog

## 0.4.0

- Turn YouTube captions off for yourself with the switch in **Settings** or `C`. The choice is saved to your account and holds for the next videos.
- The note about joining and the host in the People tab is now behind a **?** button.
- History now belongs to the voice channel and stays there after everyone leaves. This needs Stellarr's shared storage permission, which the instance owner approves with the update.
- An empty room suggests one random video from your saved spots and the channel's history. The sample clip is gone.

## 0.3.0

- A larger picture. It runs to the edges of the frame with a single row of controls under it. The title, the vote and the video links moved to the side panel, and the header is gone.
- Hide the side panel with the button in the controls or `T`, and the picture takes the full width. This replaces cinema mode.
- When only the host controls playback, the skip button votes. The vote count shows beside it, also while the panel is hidden.
- A look taken from the SyncTube cover: plum, cream and tomato red, paper-cut buttons, a halftone timeline and a new set of two-color icons.
- The people in the room sit on a sofa at the foot of the panel. A vote raises a hand, and the host holds the remote.
- The next video shows as a large frame when the panel is tall enough.
- An empty room shows two frames that meet when the room connects. The sample clip moved to the panel.
- Fixed: a jump on the timeline right after a YouTube video started could be lost.
- The queue shows who added each video by their avatar. The autoplay switch is now only in **Settings**.
- In full screen the controls keep the bottom edge, and Stellarr's dock opens from its handle.
- The first screen appears in the browser's language while the room is connecting.

## 0.2.1

- YouTube playback uses the Stellarr SDK 0.4 embed API. The shared speed control now works on the instance hostname as well as dedicated activity hosts.

## 0.2.0

- Start shared watch parties in voice channels. SyncTube has been removed from the solo activity picker.

- New layout with Queue, History, People and Settings tabs beside the player. Paste links at the top of the queue to see the title and start time before adding.
- Vote to skip. More than half of the people online skips the video. The host and the person who started the room can skip without a vote, and everyone sees who did. The instance owner can too once Stellarr marks owners in the participant list.
- The host chooses whether everyone or only the host controls playback, and turns autoplay and repeat on or off. Guests can still add videos and remove their own.
- History lists watched and skipped videos so anyone can queue them again.
- Copy a link at the current time, open the video on YouTube, switch to cinema mode, resync from the sync indicator and use keyboard shortcuts.
- Shared playback speed on dedicated activity hosts and in local previews.
- Polish and English. SyncTube follows Stellarr’s language, and **Settings → Language** overrides it.
- Your spot in each video and your language choice are saved to your account. Empty rooms offer to start where you left off.
- Avatars and usernames from Stellarr appear in the People tab.
- The room fits the activity panel at every size, from a phone to full screen. The player stays the largest 16:9 picture that fits, the tabs sit beside it or under it, and only the lists scroll. Room details moved to **Settings → The room**, and errors show at the top.

## 0.1.1

- Play YouTube videos through Stellarr’s player when the activity shares the instance hostname.

## 0.1.0

- Watch YouTube together in a voice channel. Everyone can add videos to the queue, seek and skip. Late joiners catch up to the current playback position.
- Open a private queue from **Friends → Activities → Launch for myself**, including outside a voice call.
- Set your listening volume independently. Transfer playback control to another host.
- Try the bundled sample clip offline. The activity library displays a playback icon and an illustrated watch-party cover.
