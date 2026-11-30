import { Color } from 'three';

export const CUSTOMER_LOOK = { outfit: 0x426b87, skin: 0xe2b99c, hair: 0x49372f };

export function tintCustomerMaterial(material, look) {
  const name = material.name.toLowerCase();
  if (name.includes('casual')) material.color.lerp(new Color(look.outfit), .24);
  else if (name.includes('skin')) material.color.lerp(new Color(look.skin), .12);
  else if (name.includes('hair')) material.color.lerp(new Color(look.hair), .16);
  material.envMapIntensity = 1;
  material.roughness = Math.max(material.roughness || .6, .38);
}
