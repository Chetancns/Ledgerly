module.exports = {
  testEnvironment: "jsdom",
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/src/$1" },
  transform: {
    "^.+\\.[tj]sx?$": ["ts-jest", {
      tsconfig: { module: "commonjs", jsx: "react-jsx" },
    }],
  },
};
