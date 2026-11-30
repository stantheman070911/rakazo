export const isTestFile = (file) => /(?:\.(?:test|spec)\.[^/]+|(?:^|\/)test_[^/]+\.py)$/.test(file);
