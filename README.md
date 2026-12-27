# That Night

Stand under the real sky of any night, look around, and save it as a video.

**Try it: https://keth14.github.io/that-night/**

You are put on the shore of a still lake on that night, under the sky as it was over your city.

- **A short film:** the camera looks up from the water, finds that night's Moon (correct phase and position), a planet, and a star whose light is only now reaching you.
- **Look around yourself:** drag, or hold your phone up and turn (Tilt).
- **Constellations:** switch them on to see the lines and names over the same sky; they are included in the video if left on.
- **Two of you:** add a second name and two figures stand on the shore.
- **Video and photo:** save a 9:16 video (about 25 seconds) or a still.

Everything runs in the browser. Nothing you type leaves the device.

## Run it

Serve the folder with any static server, for example `python3 -m http.server`.

## How accurate is it?

Star, Moon and planet directions are calculated for your date, time and city. The landscape is imaginary, the Moon is drawn larger than life so you can see it, and the sky is shown as it would look without city lights or clouds. Star distances carry the catalogue's measurement uncertainty.

## Credits

HYG database (CC BY-SA 4.0), d3-celestial (BSD-3-Clause), Astronomy Engine (MIT), GeoNames via all-the-cities (CC BY 4.0), Cormorant Garamond and Space Grotesk (OFL). `sky-data.js` is derived from the HYG data and keeps its CC BY-SA 4.0 licence.
