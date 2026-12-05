# Tests

Run the logic tests from the repository root with Node.js 18 or newer:

```sh
node --test tests/logic.test.cjs
```

The tests exercise the script's actual helpers using fictional groups. The optional smoke test uses a mock Facebook-like page and does not access an account:

```sh
python -m pip install playwright
python -m playwright install chromium
python tests/smoke.py
```

Set `CHROMIUM_PATH` to an existing Chromium executable if needed. The smoke test checks scanning, selection, managed/pending exclusions, confirmation, report dismissal and journal restoration. It has not yet completed in the release build environment (browser navigation was blocked); live compatibility remains unverified.
