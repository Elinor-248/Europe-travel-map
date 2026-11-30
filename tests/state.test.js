// 選取狀態與網址 hash 的測試
import { describe, it, expect, vi } from 'vitest';
import { createState, parseHash, toHash, syncWithHash } from '../src/state.js';

const codes = new Set(['CZE', 'AUT', 'FRA']);

describe('網址 hash', () => {
  it('#country=CZE 能還原成選取 CZE', () => {
    expect(parseHash('#country=CZE', codes)).toBe('CZE');
  });
  it('小寫也可以', () => {
    expect(parseHash('#country=cze', codes)).toBe('CZE');
  });
  it('不存在的代碼不會壞掉，回傳 null', () => {
    expect(parseHash('#country=XYZ', codes)).toBeNull();
    expect(parseHash('#country=POL', codes)).toBeNull();
  });
  it('亂七八糟的 hash 回傳 null', () => {
    for (const h of ['', '#', '#country=', '#country=CZEC', '#foo=bar', undefined, null]) {
      expect(parseHash(h, codes)).toBeNull();
    }
  });
  it('寫回網址', () => {
    expect(toHash('CZE')).toBe('#country=CZE');
    expect(toHash(null)).toBe('');
  });
});

describe('選取狀態', () => {
  it('可以選、可以清除，並通知訂閱者', () => {
    const s = createState(codes);
    const fn = vi.fn();
    s.subscribe(fn);
    s.select('CZE');
    expect(s.selected).toBe('CZE');
    s.clear();
    expect(s.selected).toBeNull();
    expect(fn.mock.calls).toEqual([['CZE'], [null]]);
  });
  it('選沒有行程的國家，什麼都不會變', () => {
    const s = createState(codes);
    const fn = vi.fn();
    s.subscribe(fn);
    s.select('POL');
    expect(s.selected).toBeNull();
    expect(fn).not.toHaveBeenCalled();
  });
  it('重複選同一國不會重複通知', () => {
    const s = createState(codes);
    const fn = vi.fn();
    s.subscribe(fn);
    s.select('AUT');
    s.select('AUT');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

// 模擬瀏覽器的 window，測試網址同步
function fakeWindow(hash) {
  const listeners = {};
  const win = {
    location: { pathname: '/Europe-travel-map/', search: '', hash },
    history: {
      replaceState: (_s, _t, url) => {
        const i = url.indexOf('#');
        win.location.hash = i >= 0 ? url.slice(i) : '';
      },
    },
    addEventListener: (type, fn) => (listeners[type] = fn),
    fire: (type) => listeners[type]?.(),
  };
  return win;
}

describe('和網址同步', () => {
  it('打開 #country=CZE 會直接選好 CZE', () => {
    const s = createState(codes);
    syncWithHash(s, codes, fakeWindow('#country=CZE'));
    expect(s.selected).toBe('CZE');
  });
  it('打開不存在的代碼：不選取，並把網址清乾淨', () => {
    const s = createState(codes);
    const win = fakeWindow('#country=XYZ');
    syncWithHash(s, codes, win);
    expect(s.selected).toBeNull();
    expect(win.location.hash).toBe('');
  });
  it('選取後寫進網址、清除後從網址拿掉', () => {
    const s = createState(codes);
    const win = fakeWindow('');
    syncWithHash(s, codes, win);
    s.select('FRA');
    expect(win.location.hash).toBe('#country=FRA');
    s.clear();
    expect(win.location.hash).toBe('');
  });
  it('手動改網址，選取跟著變', () => {
    const s = createState(codes);
    const win = fakeWindow('');
    syncWithHash(s, codes, win);
    win.location.hash = '#country=AUT';
    win.fire('hashchange');
    expect(s.selected).toBe('AUT');
  });
});
