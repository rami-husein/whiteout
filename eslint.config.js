import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const CORE_GLOBAL_NAMES = ['Date', 'performance', 'Intl', 'window', 'document'];

const CORE_BANNED_PROPERTIES = [
  { object: 'Math', property: 'random', message: 'Determinism (TDD 1.5): core must not use Math.random; use Rng.' },
  { object: 'Date', property: 'now', message: 'Determinism (TDD 1.5): core must not use Date.now.' },
  { object: 'performance', property: 'now', message: 'Determinism (TDD 1.5): core must not use performance.now.' },
];

const RESTRICTED_MATH_FUNCTIONS = [
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan', 'atan2',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'exp', 'expm1', 'log', 'log1p', 'log2', 'log10', 'pow',
  'cbrt', 'hypot',
];

const DETERMINISTIC_PROPERTIES = [
  ...CORE_BANNED_PROPERTIES,
  ...RESTRICTED_MATH_FUNCTIONS.map((fn) => ({
    object: 'Math',
    property: fn,
    message: `Determinism (TDD 1.5.1): Math.${fn} is not allowed under src/core/worldgen or src/vendor.`,
  })),
];

const DETERMINISTIC_GLOBALS = CORE_GLOBAL_NAMES.map((name) => ({
  name,
  message: `Determinism (TDD 1.5.1): ${name} is not allowed under src/core/worldgen or src/vendor.`,
}));

const DETERMINISTIC_SYNTAX = [
  { selector: "BinaryExpression[operator='**']", message: 'Use explicit multiplication (determinism rule 1.5)' },
  { selector: "AssignmentExpression[operator='**=']", message: 'Use explicit multiplication (determinism rule 1.5)' },
];

const CORE_GLOBALS = CORE_GLOBAL_NAMES.map((name) => ({
  name,
  message: `Determinism (TDD 1.5): core must not use ${name}.`,
}));

function layerRule(sourceLayer, forbiddenLayers, forbidThree) {
  const patterns = [];
  for (const layer of forbiddenLayers) {
    const group = [
      `**/${layer}`,
      `**/${layer}/**`,
      `../${layer}`,
      `../${layer}/**`,
      `../../${layer}`,
      `../../${layer}/**`,
      `../../../${layer}`,
      `../../../${layer}/**`,
    ];
    patterns.push({
      group,
      message: `Layering (TDD 1.3): ${sourceLayer} may not import from ${layer}.`,
    });
  }
  if (forbidThree) {
    patterns.push({
      group: ['three', 'three/**'],
      message: `Layering (TDD 1.3): ${sourceLayer} may not import three.`,
    });
  }
  return {
    files: [`src/${sourceLayer}/**/*.ts`],
    rules: {
      'no-restricted-imports': ['error', { patterns }],
    },
  };
}

const tsRecommended = tseslint.configs.recommended.map((config) => ({
  ...config,
  files: ['**/*.ts'],
}));

export default [
  {
    ignores: ['dist/**', 'node_modules/**', 'playwright-report/**', 'test-results/**'],
  },
  js.configs.recommended,
  ...tsRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
  },
  layerRule('contracts', ['core', 'vendor', 'render', 'audio', 'ui', 'platform', 'app'], true),
  layerRule('vendor', ['contracts', 'core', 'render', 'audio', 'ui', 'platform', 'app'], true),
  layerRule('core', ['render', 'audio', 'ui', 'platform', 'app'], true),
  layerRule('render', ['audio', 'ui', 'platform', 'app'], false),
  layerRule('audio', ['render', 'ui', 'platform', 'app'], true),
  layerRule('ui', ['render', 'audio', 'platform', 'app'], true),
  layerRule('platform', ['core', 'vendor', 'render', 'audio', 'ui', 'app'], true),
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-properties': ['error', ...CORE_BANNED_PROPERTIES],
      'no-restricted-globals': ['error', ...CORE_GLOBALS],
    },
  },
  {
    files: ['src/core/worldgen/**/*.ts', 'src/vendor/**/*.ts'],
    rules: {
      'no-restricted-properties': ['error', ...DETERMINISTIC_PROPERTIES],
      'no-restricted-globals': ['error', ...DETERMINISTIC_GLOBALS],
      'no-restricted-syntax': ['error', ...DETERMINISTIC_SYNTAX],
    },
  },
];
