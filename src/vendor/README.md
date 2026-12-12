# vendor/

Third-party code used to draw the artist link-preview banner (`../embed-image.js`). It is checked in here (no `npm install` needed to deploy).

- `satori.js`: [satori](https://github.com/vercel/satori) 0.10.14 (turns the banner layout into an SVG) bundled with yoga-wasm-web's pure-JS build (`yoga-wasm-web/asm`), minified. MPL-2.0.
- `resvg.js` + `resvg.wasm`: [@resvg/resvg-wasm](https://github.com/yisibl/resvg-js) 2.6.2 (turns that SVG into a PNG). MPL-2.0.

Do not edit these by hand.
