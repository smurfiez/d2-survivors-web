// @hutch cli=0.31.0 cottontail=0.7.3
export default {
	scripts: {
		install: ["hutch", "install", "--frozen-lockfile"],
		start: ["hutch", "electrobun", "dev"],
		dev: ["hutch", "electrobun", "dev", "--watch"],
		build: ["hutch", "electrobun", "build", "--env=stable"],
		test: ["node", "--test", "test/"],
	},
	electrobun: {
		version: "2.0.8",
	},
};
