import assert from 'node:assert/strict';
import {
  applyPlaceSelection,
  buildGoogleMapsSearchUrl,
  extractSavedPlaces,
  formatDistance,
  parseAtPlaceQuery,
  rankAndDedupePlaces,
} from '../src/lib/placesSearch.ts';

// 1. parseAtPlaceQuery parses foodPrefix and placeQuery around last @
assert.deepEqual(parseAtPlaceQuery('Kopi & Toast'), {
  active: false,
  foodPrefix: 'Kopi & Toast',
  placeQuery: '',
  atIndex: -1,
});
assert.deepEqual(parseAtPlaceQuery('chicken rice @northpoint'), {
  active: true,
  foodPrefix: 'chicken rice',
  placeQuery: 'northpoint',
  atIndex: 13,
});
assert.deepEqual(parseAtPlaceQuery('Email @work @junction 8'), {
  active: true,
  foodPrefix: 'Email @work',
  placeQuery: 'junction 8',
  atIndex: 12,
});
assert.deepEqual(parseAtPlaceQuery('Mala @'), {
  active: true,
  foodPrefix: 'Mala',
  placeQuery: '',
  atIndex: 5,
});

// 2. applyPlaceSelection preserves food prefix with @Place
assert.equal(
  applyPlaceSelection('chicken rice @north', 'Northpoint City'),
  'chicken rice @Northpoint City'
);
assert.equal(applyPlaceSelection('@lot1', "Lot One Shoppers' Mall"), "Lot One Shoppers' Mall");

// 3. extractSavedPlaces extracts deduplicated places ranked by frequency
const saved = extractSavedPlaces([
  { item: 'MOS Burger @Northpoint City', category: 'Food & Beverage', count: 3, lastAmount: 11.3, lastMode: 'individual' },
  { item: 'Shake Shack @ Junction 8', category: 'Food & Beverage', count: 2, lastAmount: 15, lastMode: 'individual' },
  { item: 'Kopi @northpoint city', category: 'Food & Beverage', count: 1, lastAmount: 2.2, lastMode: 'individual' },
  { item: 'Hawker Chicken Rice', category: 'Food & Beverage', count: 5, lastAmount: 6.5, lastMode: 'individual' },
]);
assert.equal(saved.length, 2);
assert.equal(saved[0].name, 'Northpoint City');
assert.equal(saved[1].name, 'Junction 8');
assert.equal(saved[0].source, 'saved');

// 4. formatDistance & buildGoogleMapsSearchUrl
assert.equal(formatDistance(undefined), '');
assert.equal(formatDistance(348.7), '349 m');
assert.equal(formatDistance(2450), '2.5 km');
assert.equal(formatDistance(152_400), '152 km');
assert.equal(
  buildGoogleMapsSearchUrl('Northpoint City'),
  'https://www.google.com/maps/search/?api=1&query=Northpoint%20City'
);

// 5. rankAndDedupePlaces ranks Singapore POI above residential street and overseas hits
const userCoords = { lat: 1.4294, lng: 103.835 }; // Near Yishun / Northpoint Singapore
const rankedNorthpoint = rankAndDedupePlaces(
  [
    {
      id: 'street-1',
      name: 'Northpoint Drive',
      subtitle: 'Yishun, Singapore',
      lat: 1.427,
      lng: 103.837,
      mapsUrl: '',
      source: 'nearby',
      osmClass: 'highway',
      osmType: 'residential',
    },
    {
      id: 'mall-1',
      name: 'Northpoint City',
      subtitle: '930 Yishun Avenue 2, Singapore',
      lat: 1.4282,
      lng: 103.8358,
      mapsUrl: '',
      source: 'nearby',
      osmClass: 'shop',
      osmType: 'mall',
    },
    {
      id: 'mall-1-dup',
      name: 'Northpoint City',
      subtitle: '',
      lat: 1.4283,
      lng: 103.8359,
      mapsUrl: '',
      source: 'nearby',
      osmClass: 'building',
      osmType: 'retail',
    },
  ],
  'northpoint',
  userCoords
);
assert.equal(rankedNorthpoint.length, 1, 'Pure highway filtered out when non-highway POI exists & within-200m dup merged');
assert.equal(rankedNorthpoint[0].name, 'Northpoint City');
assert.ok((rankedNorthpoint[0].distanceMeters ?? 9999) < 300);

// 6. rankAndDedupePlaces ranks Singapore Lot One above US Lot One
const rankedLotOne = rankAndDedupePlaces(
  [
    {
      id: 'us-lot1',
      name: 'Lot One',
      subtitle: 'Michigan, USA',
      lat: 42.963,
      lng: -85.703,
      mapsUrl: '',
      source: 'nearby',
      osmClass: 'amenity',
      osmType: 'parking',
    },
    {
      id: 'sg-lot1',
      name: "Lot One Shoppers' Mall",
      subtitle: 'Choa Chu Kang, Singapore',
      lat: 1.385,
      lng: 103.745,
      mapsUrl: '',
      source: 'nearby',
      osmClass: 'shop',
      osmType: 'mall',
    },
  ],
  'lot one',
  userCoords
);
assert.equal(rankedLotOne[0].name, "Lot One Shoppers' Mall");

// 7. Filter out residential/ATM/parking infra hits when real POI exists
const rankedInfraFiltered = rankAndDedupePlaces(
  [
    {
      id: 'atm-1',
      name: 'POSB ATM',
      subtitle: 'Yishun, Singapore',
      lat: 1.429,
      lng: 103.835,
      mapsUrl: '',
      source: 'nearby',
      osmClass: 'amenity',
      osmType: 'atm',
    },
    {
      id: 'res-1',
      name: 'Northpoint Drive',
      subtitle: 'Yishun, Singapore',
      lat: 1.428,
      lng: 103.836,
      mapsUrl: '',
      source: 'nearby',
      osmClass: 'place',
      osmType: 'residential',
    },
    {
      id: 'mall-real',
      name: 'Northpoint City',
      subtitle: '930 Yishun Avenue 2',
      lat: 1.4282,
      lng: 103.8358,
      mapsUrl: '',
      source: 'nearby',
      osmClass: 'shop',
      osmType: 'mall',
    },
  ],
  'northpoint',
  userCoords
);
assert.equal(rankedInfraFiltered.length, 1);
assert.equal(rankedInfraFiltered[0].name, 'Northpoint City');

console.log('ALL 7 PLACES SEARCH TESTS PASSED!');
