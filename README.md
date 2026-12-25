# Free Shop Tools

Free, open source tools for independent repair shop owners, served at freeshoptools.com.
Plain HTML, CSS and JavaScript with no build step and no tracking. Every tool runs in the
browser, and nothing a shop enters is sent anywhere.

## Tools

- `tools/markup-matrix/` builds a parts markup matrix: tiers by part cost, multiplier,
  markup and gross profit side by side, price cliff warnings with optional smoothing, a
  price checker, CSV export, printing and a shareable link. The pricing logic is in
  `matrix.js` and has no page code, so it can be tested on its own.

## Run locally

ES modules need a web server, so opening the file directly won't work:

```bash
python3 -m http.server 8000   # then open http://localhost:8000
```

## Tests

```bash
./scripts/test.sh    # unit tests, run in the Playwright Docker image, which ships Node
```

## Deploy

Copy the folder to any static host or web server. There is nothing to build.

## Contributing

Ideas, bug reports and fixes are welcome: open an issue or a pull request at
https://github.com/RichardLovesBacon/freeshoptools.

## License

MIT. See LICENSE.
