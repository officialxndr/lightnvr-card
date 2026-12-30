# LightNVR card for Home Assistant

Live view plus a timeline you can drag through your LightNVR recordings.

This is one folder, `custom_components/lightnvr`. It holds both the integration
(which talks to LightNVR) and the card (which it loads for you).

## Install

1. In HACS, open the three-dot menu, choose **Custom repositories**, and add
   `https://github.com/officialxndr/lightnvr-card` with the type **Integration**.
   Then find **LightNVR** in HACS and download it.
2. Restart Home Assistant.
3. In LightNVR, open **Users** and generate an API key. A separate user that can
   only view live video and recordings is safest. Generating a new key replaces
   that user's old one.
4. In Home Assistant, go to **Settings > Devices & services > Add integration**
   and pick **LightNVR**. Enter the address, such as `http://192.168.1.60:8080`
   (the LightNVR add-on uses port 7800), and the key.
5. Refresh the browser, edit a dashboard, and add the **LightNVR** card.

To install without HACS, copy `custom_components/lightnvr` from this repository
into `custom_components` in your Home Assistant config folder, then continue from
step 2.

## LightNVR settings that matter

- **Segment length (`mp4_segment_duration`): set it to 60.** LightNVR can't play
  a file until it has finished writing it. The documented default is 900 seconds,
  which means the last 15 minutes can't be scrubbed.
- **Codec: H.264** plays everywhere. If a browser can't play H.265, the card asks
  LightNVR for a converted copy, which is slow and uses CPU.
- **Preview pictures** need thumbnails turned on, with more than one per
  recording. Without that, the card hides the filmstrip and still works.
- **Event markers** only appear if detection is on in LightNVR.

## Card options

```yaml
type: custom:lightnvr-card
camera: living_room      # camera name in LightNVR
title: Living room       # optional
days: 7                  # days to show, match your retention
hours: 6                 # timeline width: 1, 6 or 24
stills: true             # filmstrip and drag previews
aspect_ratio: 16 / 9     # optional, normally detected
entry_id: abc123         # optional, only with more than one LightNVR server
```

Event color: set `lightnvr-event-color` in your theme. Everything else follows
your theme already.

## Controls

- Drag the timeline, or tap a spot on it. Left and right arrow keys work too, and
  Shift makes bigger steps.
- Previous and next jump between events. Next goes to live after the last one.
- Pausing live freezes the picture. Play then resumes from recordings.

## Security

The API key stays in Home Assistant and is never sent to the browser. Every route
needs a Home Assistant login, but any logged-in user can view every camera the
key can see.

## Releasing an update

1. Raise `version` in `manifest.json`. Browsers only load a changed card when the
   version changes.
2. Commit and push, then publish a GitHub release with a matching tag, such as
   `v0.1.1`. HACS offers it as an update.
