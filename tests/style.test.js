// 色碼要和 CLAUDE.md 第 7 節完全一致
import { it, expect } from 'vitest';
import { COLORS, ELEVATION, hexToRgb } from '../src/style.js';

it('色碼和規格一致', () => {
  expect(COLORS).toEqual({
    sea: '#F3E3C3',
    countryTop: '#E8D2A6',
    countrySide: '#CDB27F',
    originTop: '#2A7F7A',
    originSide: '#1E5E5A',
    selectedTop: '#C8553D',
    selectedSide: '#9C3F2C',
    ink: '#2B3A55',
    panel: '#FBF3E0',
  });
});

it('選中國家的高度是一般國家的 3 倍、過場約 0.6 秒', () => {
  expect(ELEVATION.selectedMultiplier).toBe(3);
  expect(ELEVATION.transitionMs).toBe(600);
});

it('hexToRgb 換算正確', () => {
  expect(hexToRgb('#C8553D')).toEqual([200, 85, 61]);
});
