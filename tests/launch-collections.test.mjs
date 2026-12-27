import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {LAUNCH_THEMES,LAUNCH_SEASONAL_THEMES,isLaunchMovie,resolveCardTheme} from '../src/engine/launchCollections.mjs';

test('public themes cover all seasons and evergreen romance', () => {
  assert.deepEqual([...LAUNCH_THEMES], ['Romance', 'Spring', 'Summer', 'Fall', 'Winter', 'Christmas']);
  assert.deepEqual([...LAUNCH_SEASONAL_THEMES], ['Spring', 'Summer', 'Fall', 'Winter', 'Christmas']);
  assert.equal(LAUNCH_THEMES.includes('Horror'), false);
});

test('explicit horror collections are excluded without guessing from titles', () => {
  assert.equal(isLaunchMovie({title:'A Romantic Movie',season:'Horror'}), false);
  assert.equal(isLaunchMovie({title:'A Romantic Movie',movie_collection:' horror '}), false);
  assert.equal(isLaunchMovie({title:'A Romantic Movie',collection:'HORROR'}), false);
  assert.equal(isLaunchMovie({title:'A Spooky Autumn Date',season:'Fall'}), true);
  assert.equal(isLaunchMovie({title:'A Christmas Romance',season:'Christmas'}), true);
  assert.equal(isLaunchMovie({title:'A Movie',season:'Unspecified'}), true);
  assert.equal(isLaunchMovie(null), false);
});

test('native multiplayer screen excludes horror and checks invite scope before joining', () => {
  const source = readFileSync(new URL('../android/app/src/main/java/com/cheeselouise/romantiverse/LiveRoomScreen.kt', import.meta.url), 'utf8');
  assert.equal(source.includes('"Horror"'), false, 'Do not expose Horror in the native launch UI');
  assert.match(source, /LaunchRoomScope\.themes\.forEach/);
  assert.match(source, /require\(LaunchRoomScope\.supports\(invited\.movie\.theme, invited\.movie\.collection\)\)/);
  assert.match(source, /require\(LaunchRoomScope\.supports\(theme, movie\.collection\)\)/);
});

test('Auto uses Christmas for unknown seasons only when Christmas appears in the title', () => {
  assert.equal(resolveCardTheme({title:'A Very Nutty Christmas', season:'Unspecified'}), 'Christmas');
  assert.equal(resolveCardTheme({title:'CHRISTMAS in July'}), 'Christmas');
  assert.equal(resolveCardTheme({title:'Santa and the Mistletoe', season:'Unspecified'}), 'Romance');
  assert.equal(resolveCardTheme({title:'Xmas Together'}), 'Romance');
  assert.equal(resolveCardTheme({title:'The Christmasville Inn'}), 'Romance');
  assert.equal(resolveCardTheme({title:'Hot Frosty', season:'Christmas'}), 'Christmas');
  assert.equal(resolveCardTheme({title:'Christmas in July', season:'Summer'}), 'Summer');
  assert.equal(resolveCardTheme({title:'Christmas in July'}, 'Fall'), 'Fall');
  assert.equal(resolveCardTheme({title:'Winter in Vail',season:'Unspecified'}),'Winter');
  assert.equal(resolveCardTheme({title:'A Winter Christmas',season:'Unspecified'}),'Christmas');
  assert.equal(resolveCardTheme({title:'A Winter Christmas',season:'Unspecified'},'Winter'),'Winter');
});
