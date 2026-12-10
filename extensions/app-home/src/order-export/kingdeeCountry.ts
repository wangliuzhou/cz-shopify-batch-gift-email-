import countries from './kingdee-countries.json' with {type:'json'};
import type {OrderAddress} from './readOrders.ts';

// Shopify usually sends just one region code for each of these pairs of Kingdee records.
const preferredCode: Record<string, string> = {AE: '145', BA: '333', DO: '132'};
const dubaiNames = new Set(['dubai', 'dubayy', '迪拜', 'دبي']);

export function kingdeeCountry(address: OrderAddress | null) {
  if (!address) return undefined;
  const name = address.country?.trim();
  const namedCountry = name ? countries.find(country => country.name.trim() === name) : undefined;
  const region = address.countryCodeV2?.trim().toUpperCase() || namedCountry?.region;
  if (!region) return undefined;
  if (region === 'AE') {
    const provinceCode = address.provinceCode?.trim().toUpperCase();
    const inDubai = [address.city, address.province].some(value => dubaiNames.has(value?.trim().toLowerCase() ?? ''));
    if (provinceCode === 'DU' || provinceCode === 'AE-DU' || inDubai) {
      return countries.find(country => country.region === 'AE-DU');
    }
  }
  if (namedCountry?.region === region) return namedCountry;
  const matches = countries.filter(country => country.region === region);
  return matches.find(country => country.code === preferredCode[region]) ?? matches[0];
}
