/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  transform: {
    // isolatedModules: transpile only (type-checking is done by `npm run typecheck`)
    '^.+\\.ts$': ['ts-jest', { tsconfig: { module: 'commonjs', moduleResolution: 'node10', ignoreDeprecations: '6.0', isolatedModules: true } }],
  },
  setupFiles: ['<rootDir>/tests/setup-env.ts'],
  testTimeout: 60_000,
};
