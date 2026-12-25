import { GeoPlacesClient, SuggestCommand } from "@aws-sdk/client-geo-places";

const places = new GeoPlacesClient({ region: process.env.AWS_REGION ?? "ap-south-1" });
export interface Spot { title: string; label: string; lat: number; lon: number }
/** Hospitals and areas in India that match the words. */
export async function suggest(q: string, near?: { lat: number; lon: number }): Promise<Spot[]> {
  const r = await places.send(new SuggestCommand({
    QueryText: q, MaxResults: 6, Language: "en", AdditionalFeatures: ["Core"], Filter: { IncludeCountries: ["IND"] },
    BiasPosition: near ? [near.lon, near.lat] : [78.96, 22.59],
  }));
  return (r.ResultItems ?? []).flatMap((i) => {
    const p = i.Place;
    return p?.Position ? [{ title: i.Title ?? p.Address?.Label ?? "", label: p.Address?.Label ?? "", lon: p.Position[0]!, lat: p.Position[1]! }] : [];
  });
}
