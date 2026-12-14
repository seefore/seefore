# Security policy

## Report a vulnerability privately

Use [GitHub’s private reporting form](https://github.com/seefore/seefore/security/advisories/new)
for all security reports. Keep the details and any proposed fix out of public issues and
pull requests until you have coordinated disclosure with the maintainers.

We support the latest stable release of seefore. If you found the problem on an older
release, please check whether it still occurs on the latest one.

## What to include

- The output of `seefore --version` or the commit you tested, plus your operating system
  and Node.js version.
- Steps to reproduce the problem, with a minimal sample model if relevant.
  Remove credentials, private code and customer data.
- What you expected, what happened, and the security impact. Explain who could trigger
  the problem and what access they would need.

If you used AI or a scanner, verify the finding yourself before submitting it. We may
close reports that contain only automated output or speculation. We do not offer a bug
bounty.

## How the local server works

`seefore --server` listens only on `127.0.0.1`, checks the `Host` header and accepts
only `GET` and `HEAD`. It serves the viewer and the selected model read-only and makes
no outbound network requests.

The viewer can reveal details of your architecture. Keep the server local and avoid
exposing it through a public proxy or tunnel.
