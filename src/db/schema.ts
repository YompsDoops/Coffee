export const SCHEMA_VERSION = 1;
export type ID = string;
export interface Base { id: ID; createdAt: number; updatedAt: number; deletedAt: number | null }
export interface Roaster extends Base { name: string; location?: string; website?: string }
export interface Place extends Base { kind: 'home' | 'cafe'; name: string; city?: string; roasterId?: ID | null }
export type Process = 'washed' | 'natural' | 'honey' | 'anaerobic' | 'other' | 'unknown';
export type RoastLevel = 'light' | 'medium-light' | 'medium' | 'medium-dark' | 'dark' | 'unknown';
export interface Bean extends Base {
  roasterId: ID; name: string; origin: string; process: Process;
  variety?: string; roastLevel: RoastLevel; roastDate?: string /* YYYY-MM-DD */; roasterNotes: string;
  photoIds: ID[]; wouldRebuy: boolean; onHand: boolean; whereToBuy?: string; personalNotes?: string;
}
export interface Sliders { acidity: number | null; sweetness: number | null; body: number | null; bitterness: number | null }
export interface Drink extends Base {
  at: number; placeId: ID; drinkType: string; beanId: ID | null;
  unknownBeanLabel?: string; milk?: string; sliders: Sliders; flavourTags: string[]; notes: string;
  rating: number; photoId?: ID | null;
}
export interface PhotoMeta extends Base { driveFileId: string | null; width: number; height: number; bytes: number }
export interface OptionRecord extends Base {
  kind: 'drinkType' | 'flavourTag' | 'milk'; value: string;
  parent?: string; hasMilk?: boolean; hidden: boolean; order: number;
}
export interface Favourite extends Base { drinkType: string; beanId: ID; rank: number }
export interface Snapshot {
  schemaVersion: number; exportedAt: number; roasters: Roaster[]; places: Place[];
  beans: Bean[]; drinks: Drink[]; photos: PhotoMeta[]; options: OptionRecord[]; favourites: Favourite[];
}
export const SYNCED_TABLES = ['roasters', 'places', 'beans', 'drinks', 'photos', 'options', 'favourites'] as const;
