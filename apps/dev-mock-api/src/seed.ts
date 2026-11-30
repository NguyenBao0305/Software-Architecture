import type { Direction } from '@tmc/contracts';

export type FactoryId = 'BD' | 'LA';

export const FACTORIES: Record<FactoryId, { name: string }> = {
  BD: { name: 'Nhà máy Bình Dương' },
  LA: { name: 'Nhà máy Long An' },
};

export interface StationSeed {
  station_id: string;
  factory_id: FactoryId;
  direction: Direction;
  enabled: boolean;
  dev_key: string;
}

export const STATIONS: StationSeed[] = [
  { station_id: 'BD-IN-01', factory_id: 'BD', direction: 'IN', enabled: true, dev_key: 'dev-key-BD-IN-01' },
  { station_id: 'BD-OUT-01', factory_id: 'BD', direction: 'OUT', enabled: true, dev_key: 'dev-key-BD-OUT-01' },
  { station_id: 'LA-IN-01', factory_id: 'LA', direction: 'IN', enabled: true, dev_key: 'dev-key-LA-IN-01' },
  { station_id: 'LA-OUT-01', factory_id: 'LA', direction: 'OUT', enabled: true, dev_key: 'dev-key-LA-OUT-01' },
  { station_id: 'BD-IN-99', factory_id: 'BD', direction: 'IN', enabled: false, dev_key: 'dev-key-BD-IN-99' },
];

export interface EmployeeSeed {
  username: string;
  password: string;
  employee_id: string;
  display_name: string;
  employment_status: 'ACTIVE' | 'INACTIVE';
  factories: FactoryId[];
}

export const EMPLOYEES: EmployeeSeed[] = [
  { username: 'nv.an', password: 'demo123', employee_id: 'EMP0001', display_name: 'Nguyễn Văn An', employment_status: 'ACTIVE', factories: ['BD'] },
  { username: 'nv.binh', password: 'demo123', employee_id: 'EMP0002', display_name: 'Trần Thị Bình', employment_status: 'ACTIVE', factories: ['BD', 'LA'] },
  { username: 'nv.cuong', password: 'demo123', employee_id: 'EMP0003', display_name: 'Lê Văn Cường', employment_status: 'ACTIVE', factories: ['LA'] },
  { username: 'nv.dung', password: 'demo123', employee_id: 'EMP0004', display_name: 'Phạm Thị Dung', employment_status: 'INACTIVE', factories: ['LA'] },
];
