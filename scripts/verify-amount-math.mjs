import assert from 'node:assert/strict';
import { appendMathOperator, evaluateAmountExpression } from '../src/lib/amountMath.ts';

// 1. Plain numbers & formatting
assert.deepEqual(evaluateAmountExpression(''), { value: null, isExpression: false, error: false });
assert.deepEqual(evaluateAmountExpression('12.5'), { value: 12.5, isExpression: false, error: false });
assert.deepEqual(evaluateAmountExpression(' $8.90 '), { value: 8.9, isExpression: false, error: false });

// 2. Arithmetic expressions & splitting bills
assert.deepEqual(evaluateAmountExpression('18.50/2'), { value: 9.25, isExpression: true, error: false });
assert.deepEqual(evaluateAmountExpression('6.5+1.8'), { value: 8.3, isExpression: true, error: false });
assert.deepEqual(evaluateAmountExpression('(12+4)/2'), { value: 8, isExpression: true, error: false });
assert.deepEqual(evaluateAmountExpression('10*1.1'), { value: 11, isExpression: true, error: false });
assert.deepEqual(evaluateAmountExpression('24.6÷2'), { value: 12.3, isExpression: true, error: false });
assert.deepEqual(evaluateAmountExpression('3 x 4.5'), { value: 13.5, isExpression: true, error: false });

// 3. Invalid expressions & divide-by-zero rejection
assert.deepEqual(evaluateAmountExpression('10/0'), { value: null, isExpression: true, error: true });
assert.deepEqual(evaluateAmountExpression('abc'), { value: null, isExpression: true, error: true });
assert.deepEqual(evaluateAmountExpression('5++'), { value: null, isExpression: true, error: true });
assert.deepEqual(evaluateAmountExpression('()'), { value: null, isExpression: true, error: true });

// 4. Quick mobile button helpers
assert.equal(appendMathOperator('24.6', '/2'), '24.6/2');
assert.equal(appendMathOperator('6.5+1.5', '/2'), '(6.5+1.5)/2');
assert.equal(appendMathOperator('6.5', '+'), '6.5+');
assert.equal(appendMathOperator('6.5+', '+'), '6.5+');
assert.equal(appendMathOperator('', '/2'), '');

console.log('ALL AMOUNT MATH TESTS PASSED!');
