import { describe, expect, it } from 'vitest';
import { isPlaylistId, isVideoId, parseYouTubeLink, playerQuery } from './youtube';

const ID = 'dQw4w9WgXcQ';
const LIST = 'PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI';

describe('parseYouTubeLink', () => {
  it.each([
    [`https://www.youtube.com/watch?v=${ID}`],
    [`https://youtube.com/watch?v=${ID}&t=42s`],
    [`https://m.youtube.com/watch?v=${ID}`],
    [`https://music.youtube.com/watch?v=${ID}`],
    [`https://youtu.be/${ID}`],
    [`https://youtu.be/${ID}?si=abc123`],
    [`https://www.youtube.com/shorts/${ID}`],
    [`https://www.youtube.com/embed/${ID}`],
    [`https://www.youtube.com/live/${ID}`],
    [`youtube.com/watch?v=${ID}`],
    [`  https://www.youtube.com/watch?v=${ID}  `],
    [ID],
  ])('finds the video in %s', (input) => {
    expect(parseYouTubeLink(input)).toEqual({ videoId: ID });
  });

  it('reads playlists, alone or with a starting video', () => {
    expect(parseYouTubeLink(`https://www.youtube.com/playlist?list=${LIST}`)).toEqual({ playlistId: LIST });
    expect(parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&list=${LIST}&index=3`)).toEqual({ videoId: ID, playlistId: LIST });
  });

  it.each([
    [''],
    ['   '],
    ['hello'],
    ['https://example.com/watch?v=' + ID],
    ['https://youtube.com.evil.example/watch?v=' + ID],
    ['https://notyoutube.com/watch?v=' + ID],
    ['javascript:alert(1)'],
    ['file:///etc/passwd'],
    [`https://www.youtube.com/watch?v=short`],
    [`https://www.youtube.com/watch?v=${ID}x`],
    [`https://www.youtube.com/watch`],
    [`https://www.youtube.com/`],
    ['x'.repeat(500)],
  ])('rejects %s', (input) => {
    expect(parseYouTubeLink(input)).toBeNull();
  });

  it('keeps only validated ids: a hostile query never gets through', () => {
    const r = parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}&list=<script>alert(1)</script>`);
    expect(r).toEqual({ videoId: ID });
    // junk glued to the id is rejected outright rather than partly accepted
    expect(parseYouTubeLink(`https://www.youtube.com/watch?v=${ID}"onload="x`)).toBeNull();
  });

  it('id validators', () => {
    expect(isVideoId(ID)).toBe(true);
    expect(isVideoId('too short')).toBe(false);
    expect(isPlaylistId(LIST)).toBe(true);
    expect(isPlaylistId('a/b')).toBe(false);
  });
});

describe('playerQuery', () => {
  it('encodes the ids and a clamped volume', () => {
    expect(playerQuery({ videoId: ID }, 40)).toBe(`v=${ID}&vol=40`);
    expect(playerQuery({ videoId: ID, playlistId: LIST }, 250)).toBe(`v=${ID}&list=${LIST}&vol=100`);
    expect(playerQuery({ playlistId: LIST }, -5)).toBe(`list=${LIST}&vol=0`);
  });
});
