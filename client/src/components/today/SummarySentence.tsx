import type { HouseRow } from '../../types/today';

const numberFormatter = new Intl.NumberFormat('en-KE');

function plural(count: number, singular: string, pluralWord: string): string {
  return `${count} ${count === 1 ? singular : pluralWord}`;
}

export function SummarySentence({ houses }: { houses: HouseRow[] }) {
  const layerHouses = houses.filter((house) => !house.isChicks);
  const missingEggs = layerHouses.filter((house) => house.eggsToday === null).length;
  const eggsRecorded = layerHouses.reduce(
    (total, house) => total + (house.eggsToday ?? 0),
    0,
  );

  let sentence: string;
  if (layerHouses.length === 0) {
    sentence = 'No egg houses are active.';
  } else if (missingEggs > 0) {
    sentence = `${plural(missingEggs, 'house', 'houses')} still need today's eggs.`;
  } else {
    sentence = `All egg houses have today's eggs recorded (${numberFormatter.format(eggsRecorded)} eggs so far).`;
  }

  return <p className="text-body text-muted tabular-nums">{sentence}</p>;
}
