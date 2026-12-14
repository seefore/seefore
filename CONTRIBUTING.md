# Contributing to seefore

Please [report suspected vulnerabilities privately](SECURITY.md).

For a bug, share the smallest example that shows the problem, the command you ran,
your seefore version and the result you expected. For a substantial change, please
[open an issue](https://github.com/seefore/seefore/issues/new) first so we can discuss
the problem and agree on the scope.

## Run seefore from a checkout

Use Node.js 24 or later and npm. From the repository root, install the dependencies
and check the [City Rides example](examples/README.md).

```sh
npm ci
node bin/seefore.js check --workdir=examples/city-rides
```

Run `npm run dev` to explore the example in the viewer while you edit the code.

## Prepare a pull request

- Keep the change focused. Explain what changes for users and how you tested it.
- For a bug fix, add a regression test that fails before the fix. For a change to the
  model format or checker, read the [spec rules](spec/SPEC_RULES.md) and update the
  relevant examples and tests together.
- Review and test everything you submit, including work produced with AI assistance.

Run `npm run check` before submitting. It checks types, builds the package and both
demos, then runs the tests. Browser tests use Chrome or Chromium. Set `CHROME` to the
browser executable if needed. These tests are skipped locally when no browser is
found and are required in CI.

## License

Only submit work you have the right to contribute. Unless you explicitly state
otherwise, contributions you intentionally submit for inclusion in seefore are
licensed under the [Apache License 2.0](LICENSE), as described in section 5.
