# That Night

The real sky over any city on any night, played as a short film and saved as a reel or a poster.

**Try it: https://keth14.github.io/that-night/**

A short film with one thing on screen at a time:

1. Your date, and the real sky that was overhead.
2. The view swings round to one star, about as many light-years away as the years since that night.
3. Its light travels to you while the years count up, one rising note per year. It arrives tonight.

- **Recent dates:** too new for starlight to have made the trip, so the light of that night sets off towards Alpha Centauri and you see when it gets there.
- **Two dates:** two stars, two beams of light, one meeting place.
- **Reel and poster:** 9:16 video (about 20 seconds) and a 2160 × 3840 image.

Everything runs in the browser. Nothing you type leaves the device.

## Run it

Serve the folder with any static server, for example `python3 -m http.server`.

## How accurate is it?

Positions use J2000 catalogue coordinates rotated to your date and place. Stars are drawn down to magnitude 5.6; city lights, clouds and atmospheric refraction are not modelled. Star distances carry the catalogue's measurement uncertainty, so "the month that light left" is approximate for that reason.

## Credits

HYG database (CC BY-SA 4.0), d3-celestial (BSD-3-Clause), Astronomy Engine (MIT), GeoNames via all-the-cities (CC BY 4.0), Cormorant Garamond and Space Grotesk (OFL). `sky-data.js` is derived from the HYG data and keeps its CC BY-SA 4.0 licence.
