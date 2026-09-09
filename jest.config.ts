import type {Config} from 'jest';

const config: Config = {
  clearMocks: true,
  coverageDirectory: '.coverage',
  coverageProvider: 'v8',
  coveragePathIgnorePatterns: ['<rootDir>/node_modules/', '<rootDir>/build/'],
  maxWorkers: 4,
  workerIdleMemoryLimit: '1GB',
  preset: 'ts-jest',
  testEnvironment: 'node',
  testPathIgnorePatterns: ['<rootDir>/node_modules/', '<rootDir>/build/'],
  transform: {
    '^.+\.ts$': [
      'ts-jest',
      {
        tsconfig: 'tsconfig.json',
      },
    ],
  },
};

export default config;
