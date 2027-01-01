import test from 'node:test';
import assert from 'node:assert/strict';
import { publicAuthorityFor, medicalCandidates, agencyLinks } from './public-authorities.ts';
import { selectRelevantPassage } from './verification.service.ts';

test('topic routing selects bounded public directories and leaves unrelated claims alone', () => {
  assert.equal(publicAuthorityFor('The anatomy of human kidneys includes nephrons.'), 'medical');
  assert.equal(publicAuthorityFor('Ocean waves travel at different speeds.'), 'ocean');
  assert.equal(publicAuthorityFor('Berlin hosted an event in 1990.'), 'berlin-history');
  assert.equal(publicAuthorityFor('The capital of Japan is Tokyo.'), undefined);
});

test('medical discovery ranks reference titles, rejects unsafe schemes and deduplicates URLs', () => {
  const xml = '<nlmSearchResult><list><document><site title="Kidney anatomy" url="https://example.edu/kidneys"><organization>Example University</organization></site><site title="Kidney anatomy" url="javascript:bad"/><site title="Kidney anatomy" url="https://example.edu/kidneys"/></document></list></nlmSearchResult>';
  assert.deepEqual(medicalCandidates(xml, 'kidney anatomy').map(x=>x.url), ['https://example.edu/kidneys']);
});

test('public agency links remain same-host and favor explanatory reference pages', () => {
  const html = '<a href="https://unrelated.example/insight/waves">Understanding ocean waves</a><a href="/podcast/waves">Ocean waves</a><a href="/insight/waves">Understanding ocean waves</a>';
  assert.equal(agencyLinks(html, 'ocean waves', 'https://www.fisheries.noaa.gov/search','www.fisheries.noaa.gov')[0]?.url,'https://www.fisheries.noaa.gov/insight/waves');
  assert.ok(agencyLinks(html, 'ocean waves','https://www.fisheries.noaa.gov/search','www.fisheries.noaa.gov').every(x=>x.url.includes('fisheries.noaa.gov')));
});

test('passage selection preserves the specific medium in a comparison', () => {
  const text = 'Sound propagates through air and fresh water. '.repeat(80) + 'In salt water, sound travels at a different speed than air. ' + 'More information. '.repeat(150);
  const passage = selectRelevantPassage(text,'Sound travels more slowly in seawater than air.');
  assert.match(passage,/salt water/);
});

test('separate measured medium excerpts remain verbatim and explicitly mark omitted text', () => {
  const air = 'The speed of sound in air is about 343 m/s.';
  const water = 'In salt water, sound travels at around 1500 m/s.';
  const text = air + ' Background detail.'.repeat(200) + '\n\n' + water;
  const result = selectRelevantPassage(text, 'Sound travels more slowly in seawater than air.');
  assert.equal(result, air + '\n\n[…]\n\n' + water);
  assert.ok(result.length < 2000);
});
