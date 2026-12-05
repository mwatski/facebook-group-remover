# Facebook Group Remover

A JavaScript utility for leaving multiple Facebook groups from the desktop group list. I started this project because leaving years of accumulated memberships one at a time was tedious.

The script scans your groups, lets you choose which ones to leave, and processes the selection through Facebook's normal interface. No extension or installation is required.

## Usage

1. Open [Your groups](https://www.facebook.com/groups/joins/) in Chrome or Edge on a desktop. Set Facebook's language to English and expand **See more** under **Groups you manage**, if present.
2. Open [facebook-group-remover.js](facebook-group-remover.js), click **Raw**, and review and copy the code.
3. Open Developer Tools (`F12`), select **Console**, paste the reviewed code and press Enter. Console scripts run with access to your logged-in page. Never run untrusted code or bypass browser security warnings.
4. Click **Scan / audit** in the floating panel. Scanning is read-only. If the count does not match, repeat the scan before proceeding.
5. Check the groups you want to leave. Nothing is selected initially. **Select all eligible** includes groups hidden by search; uncheck the ones you want to keep.
6. Click **Run selected** and confirm. Keep the tab visible. Use **Stop** to interrupt the run.
7. Refresh the same tab, reinstall the script and scan again to audit the result. Check uncertain groups individually.

## Limitations

- This is an experimental utility. The original personal prototype was used on Facebook; this generalized version has not yet been tested on a live account.
- It excludes detected managed groups and pending or unknown entries. A group can still appear in the list after departure; a counter decrease is not proof of removal.
- The attempt journal survives a refresh in the same tab. Selections do not. Keep the same account throughout the session. Previously attempted groups are not automatically retried.
- Facebook may change its interface or restrict automated actions. Stop if a restriction or unfamiliar dialog appears; do not bypass it. Review [Facebook's terms](https://www.facebook.com/legal/terms) before use.
- Leaving a group does not remove existing posts, comments or mentions. Rejoining may require approval.

## Privacy

The script makes no independent network requests. Group names, IDs and the attempt journal remain in the browser's session storage unless you export or share them. Facebook processes the normal UI actions. Do not commit exports or raw browser logs to GitHub; they can contain sensitive personal data.

## Using AI (optional)

If you want help sorting groups or debugging, give your assistant the source, this README and only a redacted inventory or error message. For example:

> Review this script. Help me choose groups to keep according to my preferences, explain any failures, and suggest minimal fixes. Do not change the selection safeguards or retry restrictions. Never request credentials, cookies or access tokens.

Review all proposed selections and code changes yourself.

## Tests

```sh
node --check facebook-group-remover.js
node --test tests/logic.test.cjs
```

See [tests/README.md](tests/README.md) for the optional offline browser fixture. Logic tests do not establish live Facebook compatibility.

Development and documentation were AI-assisted and refined through manual testing of the personal prototype.

## License

[MIT](LICENSE). Unofficial; not affiliated with Meta.
