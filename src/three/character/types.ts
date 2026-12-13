import * as THREE from 'three';

export type HairStyleId = 'spiky' | 'undercut' | 'bob' | 'ponytail' | 'cap' | 'bald';
export type ShirtStyleId = 'tshirt' | 'hoodie' | 'jacket' | 'armor' | 'tank';
export type PantsStyleId = 'jeans' | 'shorts' | 'cargo' | 'trackpants' | 'greaves';

export interface CharacterAppearance {
  skinColor: string;
  hairStyle: HairStyleId;
  hairColor: string;
  shirtStyle: ShirtStyleId;
  shirtColor: string;
  shirtAccentColor: string;
  pantsStyle: PantsStyleId;
  pantsColor: string;
  shoeColor: string;
}

export interface StyleOption<T extends string> {
  id: T;
  label: string;
  description: string;
}

export interface ModularPartBuild {
  dispose: () => void;
}

export interface ShirtBuild extends ModularPartBuild {
  torsoGroup: THREE.Group;
  leftSleeveGroup: THREE.Group;
  rightSleeveGroup: THREE.Group;
}

export interface PantsBuild extends ModularPartBuild {
  leftLegGroup: THREE.Group;
  rightLegGroup: THREE.Group;
}

export const DEFAULT_APPEARANCE: CharacterAppearance = {
  skinColor: '#f6c8a8',
  hairStyle: 'spiky',
  hairColor: '#1e293b',
  shirtStyle: 'jacket',
  shirtColor: '#2563eb',
  shirtAccentColor: '#38bdf8',
  pantsStyle: 'cargo',
  pantsColor: '#334155',
  shoeColor: '#0f172a'
};

export const HAIR_OPTIONS: StyleOption<HairStyleId>[] = [
  { id: 'spiky', label: 'Tóc Gai (Spiky)', description: 'Dựng nhọn năng động kiểu Roblox/Anime' },
  { id: 'undercut', label: 'Undercut', description: 'Vuốt lệch hiện đại, gọn hai bên' },
  { id: 'bob', label: 'Tóc Ngang Vai', description: 'Mái bằng ôm hai bên má' },
  { id: 'ponytail', label: 'Đuôi Ngựa', description: 'Buộc cao phía sau gáy (rõ từ góc TPS)' },
  { id: 'cap', label: 'Mũ Lưỡi Trai', description: 'Nón thể thao kèm tóc mái lộ bên dưới' },
  { id: 'bald', label: 'Không Tóc', description: 'Đầu trọc cổ điển' }
];

export const SHIRT_OPTIONS: StyleOption<ShirtStyleId>[] = [
  { id: 'jacket', label: 'Áo Khoác', description: 'Áo khoác mở khóa kèm áo thun trong' },
  { id: 'hoodie', label: 'Hoodie Có Mũ', description: 'Mũ trùm sau gáy + túi trước + tay dài' },
  { id: 'tshirt', label: 'Áo Thun', description: 'Áo phông cổ tròn tay ngắn' },
  { id: 'armor', label: 'Giáp Chiến Thuật', description: 'Giáp ngực + cầu vai + thắt lưng' },
  { id: 'tank', label: 'Áo Ba Lỗ', description: 'Thoáng tay, phong cách thể thao' }
];

export const PANTS_OPTIONS: StyleOption<PantsStyleId>[] = [
  { id: 'cargo', label: 'Quần Túi Hộp', description: 'Quần chiến thuật có túi đùi hai bên' },
  { id: 'jeans', label: 'Quần Jean', description: 'Dáng dài gọn, xắn gấu nhẹ' },
  { id: 'trackpants', label: 'Quần Thể Thao', description: 'Sọc bên hông + giày sneaker' },
  { id: 'shorts', label: 'Quần Short', description: 'Quần đùi lộ bắp chân + giày cổ thấp' },
  { id: 'greaves', label: 'Giáp Chân', description: 'Bọc ống đồng kim loại đồng bộ giáp' }
];

export const COLOR_PRESETS = {
  skin: ['#fde2cc', '#f6c8a8', '#e5a97c', '#c68652', '#8d5524'],
  hair: ['#1e293b', '#451a03', '#b45309', '#facc15', '#dc2626', '#7c3aed', '#e2e8f0'],
  shirt: ['#2563eb', '#dc2626', '#059669', '#7c3aed', '#ea580c', '#1e293b', '#f8fafc'],
  accent: ['#38bdf8', '#fbbf24', '#f43f5e', '#34d399', '#a78bfa', '#e2e8f0'],
  pants: ['#334155', '#1d4ed8', '#14532d', '#44403c', '#0f172a', '#78350f'],
  shoes: ['#0f172a', '#dc2626', '#f8fafc', '#92400e', '#0284c7']
};
