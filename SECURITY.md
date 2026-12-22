# Reporting a security issue

Use GitHub's **Report a vulnerability** option in this repository if available.
If it is unavailable, open an issue asking for a private contact without describing
the problem. Include affected package versions, the renderer revision, a minimal
example with dummy data and the expected and actual behavior in the private report.

Keep credentials, private URLs, device details, source maps, application archives
and installation logs out of public issues. If a secret was exposed, rotate it.

## Running the checks safely

Use a clean checkout and a public-only npm configuration. Treat changes to
lockfiles, build plugins, actions and test tools as executable code. The checks
disable installation scripts but run build tools and load package code. Keep
publishing credentials and device passwords out of the job.

Review exact versions, archive integrity and registrations before approving a
companion. A trust entry covers the entire provider at that version. Its build
plugins run on the build machine, and runtime code shares the app's privileges.
Review any proposed update before granting the new version access.
