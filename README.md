# That Night

The real sky over any city on any night, played as a short film and saved as a reel or a poster.

**Try it: https://keth14.github.io/that-night/**

- **Time rewind** from today back to your date, with the Moon and planets in their calculated places.
- **Your star:** a star about as many light-years away as the years since that night, so the light arriving now left around then.
- **Recent dates:** if the night is too recent for any starlight, it shows when the light of that night reaches Alpha Centauri.
- **Two skies:** add a second date and both merge into one map, with a line between your two stars.
- **Your night has a tune:** one chime for each constellation overhead.
- **Reel and poster:** 9:16 video (up to about 20 seconds) and a 2160 × 3840 image.

Everything runs in the browser. Nothing you type leaves the device.

## Run it

Serve the folder with any static server, for example `python3 -m http.server`.

## How accurate is it?

Positions use J2000 catalogue coordinates rotated to your date and place. Stars go down to magnitude 6; city lights, clouds and atmospheric refraction are not modelled. Star distances carry the catalogue's measurement uncertainty, so "the month that light left" is approximate for that reason.

## Credits

HYG database (CC BY-SA 4.0), d3-celestial (BSD-3-Clause), Astronomy Engine (MIT), GeoNames via all-the-cities (CC BY 4.0), Cormorant Garamond and Space Grotesk (OFL). `sky-data.js` is derived from the HYG data and keeps its CC BY-SA 4.0 licence.
