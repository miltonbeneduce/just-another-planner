import { describe, expect, it } from 'vitest';
import { parseLine, parseDump } from './parse';

// Saturday 19 December 2026, 21:00
const now = new Date(2026, 11, 19, 21, 0);
const p = (s: string) => parseLine(s, { now });

describe('parseLine – Swedish', () => {
  it('weekday + bare hour', () => {
    expect(p('tandläkare tis 16')).toEqual({ kind: 'event', title: 'Tandläkare', date: '2026-12-22', time: '16:00', dur: undefined, repeat: null });
  });
  it('repeating days with hour', () => {
    expect(p('gym varje mån ons fre 7')).toMatchObject({ kind: 'event', title: 'Gym', date: '2026-12-21', time: '07:00', repeat: [0, 2, 4] });
  });
  it('every day', () => {
    expect(p('promenad varje dag 18')).toMatchObject({ title: 'Promenad', time: '18:00', repeat: [0, 1, 2, 3, 4, 5, 6], date: '2026-12-19' });
  });
  it('weekdays', () => {
    expect(p('plugga vardagar kl 16')).toMatchObject({ title: 'Plugga', time: '16:00', repeat: [0, 1, 2, 3, 4], date: '2026-12-21' });
  });
  it('plural day names mean repeat', () => {
    expect(p('fotboll tisdagar och torsdagar 18:30')).toMatchObject({ title: 'Fotboll', time: '18:30', repeat: [1, 3] });
  });
  it('duration with i', () => {
    expect(p('ring mamma lör 10 i 45 min')).toMatchObject({ title: 'Ring mamma', date: '2026-12-19', time: '10:00', dur: 45 });
  });
  it('hours duration with comma', () => {
    expect(p('dejt lör 19:30 i 1,5 h')).toMatchObject({ title: 'Dejt', time: '19:30', dur: 90 });
  });
  it('time range', () => {
    expect(p('jobb mån 9-17')).toMatchObject({ title: 'Jobb', date: '2026-12-21', time: '09:00', dur: 480 });
  });
  it('tomorrow', () => {
    expect(p('imorgon 9 plugga matte')).toMatchObject({ title: 'Plugga matte', date: '2026-12-20', time: '09:00' });
  });
  it('i morgon with kl', () => {
    expect(p('frisör i morgon kl 14.30')).toMatchObject({ title: 'Frisör', date: '2026-12-20', time: '14:30' });
  });
  it('tonight defaults to 19', () => {
    expect(p('film ikväll')).toMatchObject({ title: 'Film', date: '2026-12-19', time: '19:00' });
  });
  it('date with month name rolls to next year when passed', () => {
    expect(p('mattetenta 15 jan')).toMatchObject({ title: 'Mattetenta', date: '2027-01-15', time: null });
  });
  it('numeric date', () => {
    expect(p('prov 12/2 kl 8')).toMatchObject({ title: 'Prov', date: '2027-02-12', time: '08:00' });
  });
  it('på + weekday + kl', () => {
    expect(p('möte på fredag kl 9')).toMatchObject({ title: 'Möte', date: '2026-12-25', time: '09:00' });
  });
  it('nästa + weekday', () => {
    expect(p('nästa tisdag tandläkare 14:30')).toMatchObject({ title: 'Tandläkare', date: '2026-12-22', time: '14:30' });
  });
  it('time at end means today', () => {
    expect(p('lunch med Sam 13')).toMatchObject({ title: 'Lunch med Sam', date: '2026-12-19', time: '13:00' });
  });
  it('defaultDate is used for time-only lines', () => {
    expect(parseLine('lunch med Sam 13', { now, defaultDate: '2026-12-21' })).toMatchObject({ date: '2026-12-21' });
  });
  it('plain things go to the list', () => {
    expect(p('köp blommor')).toEqual({ kind: 'list', title: 'Köp blommor' });
    expect(p('köp 2 mjölk')).toEqual({ kind: 'list', title: 'Köp 2 mjölk' });
    expect(p('läs 20 sidor')).toEqual({ kind: 'list', title: 'Läs 20 sidor' });
  });
  it('christmas word is not a month', () => {
    expect(p('köp julklappar')).toEqual({ kind: 'list', title: 'Köp julklappar' });
  });
  it('small trailing numbers are not times', () => {
    expect(p('spring 5')).toEqual({ kind: 'list', title: 'Spring 5' });
  });
  it('empty input', () => {
    expect(p('   ')).toBeNull();
  });
});

describe('parseLine – English', () => {
  it('call Mom thu 11am for 45 min', () => {
    expect(p('call Mom thu 11am for 45 min')).toMatchObject({ title: 'Call Mom', date: '2026-12-24', time: '11:00', dur: 45 });
  });
  it('gym every mon wed fri 7am', () => {
    expect(p('gym every mon wed fri 7am')).toMatchObject({ title: 'Gym', time: '07:00', repeat: [0, 2, 4] });
  });
  it('dentist tue 4pm', () => {
    expect(p('dentist tue 4pm')).toMatchObject({ title: 'Dentist', date: '2026-12-22', time: '16:00' });
  });
  it('date night sat 7:30pm', () => {
    expect(p('date night sat 7:30pm')).toMatchObject({ title: 'Date night', date: '2026-12-19', time: '19:30' });
  });
  it('buy flowers', () => {
    expect(p('buy flowers')).toEqual({ kind: 'list', title: 'Buy flowers' });
  });
});

describe('parseDump', () => {
  it('splits lines and bullets', () => {
    const r = parseDump('- tandläkare tis 16\n• köp blommor\n\ngym varje mån ons fre 7', { now });
    expect(r.map((x) => x.kind)).toEqual(['event', 'list', 'event']);
  });
});
