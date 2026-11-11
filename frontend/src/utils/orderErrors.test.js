import { describe, expect, it } from 'vitest';
import { describeOrderError } from './orderErrors.js';

describe('describeOrderError', () => {
  it('names the fields the server refused', () => {
    const error = { code: 'INVALID_ORDER', message: 'Check the customer and cart information.', details: { fieldErrors: { address: ['Too small'], email: ['Invalid email address'] } } };
    expect(describeOrderError(error)).toBe('Please check your delivery address, email address.');
  });

  it('keeps the server message for stock and network errors', () => {
    expect(describeOrderError({ code: 'INSUFFICIENT_STOCK', message: 'Only 6 unit(s) of 1080p Webcam are available.' }))
      .toBe('Only 6 unit(s) of 1080p Webcam are available.');
    expect(describeOrderError({ code: 'NETWORK_ERROR', message: 'Could not reach the ShopSmart server.' }))
      .toBe('Could not reach the ShopSmart server.');
  });
});
