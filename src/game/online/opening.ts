// PLAY ONLINE's switch for the release build (HOR-7540; the design, section 10): the one line opening day changes.
// false in every release until the owner says online opens; true in the commit that opens it, and from then on. The
// website's build and the desktop app's three installers are built from the same commit, so they open together; a
// rollback to a release before it closes it again. config.ts reads it (a live build's server: live's, or none), the
// build writes it into build.json (`online`, vite.config.ts), and deploy/deploy.sh gates on it: live's server answering,
// the build's simulation put into live's buckets before the site goes live, and the first opening asked for by name
// (docs/release.md, "Opening day"). A dev build and the preview at /next/ play on staging whatever it says.
export const ONLINE_OPEN: boolean = true;
