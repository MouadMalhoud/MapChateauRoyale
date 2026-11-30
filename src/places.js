// Les « lieux » du plan : deux étages et le parking (vue aérienne).
// En base, ils sont tous stockés dans la colonne `floor` : 1, 2 et 3 (= parking).
export const PARKING = 3;

export const PLACES = [
  { id: 1, name: 'Étage 1', image: 'etage1.png' },
  { id: 2, name: 'Étage 2', image: 'etage2.png' },
  { id: PARKING, name: 'Parking', image: 'parking-aerien.png' },
];

export const placeName = (id) => PLACES.find((place) => place.id === Number(id))?.name ?? `Étage ${id}`;
export const placeImage = (id) => `${import.meta.env.BASE_URL}plans/${PLACES.find((place) => place.id === id).image}`;
