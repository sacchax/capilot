import { describe, expect, it } from 'vitest';
import { normalizePath } from './index.js';

describe('normalizePath', () => {
  it('adds a leading slash', () => {
    expect(normalizePath('users')).toBe('/users');
  });

  it('collapses duplicate slashes', () => {
    expect(normalizePath('/users//:id/')).toBe('/users/:id');
  });

  it('preserves root path', () => {
    expect(normalizePath('/')).toBe('/');
  });
});
