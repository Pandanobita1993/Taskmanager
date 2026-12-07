import assert from 'node:assert/strict';
import { compareAgencyCodes } from '../src/lib/bhxhAgencies.ts';

const agencies = [
  { id: '1', agency_code: '09200', name: 'BHXH TP Cần Thơ', is_active: true },
  { id: '2', agency_code: '08008', name: 'BHXH Cơ sở Hậu Nghĩa', is_active: true },
  { id: '3', agency_code: '07901', name: 'BHXH Quận 1', is_active: true },
  { id: '4', agency_code: '08003', name: 'BHXH Huyện Đức Hòa', is_active: true },
  { id: '5', agency_code: '07902', name: 'BHXH Quận Bình Thạnh', is_active: true },
  { id: '6', agency_code: '00123', name: 'BHXH Mẫu', is_active: false },
  { id: '7', agency_code: '08008', name: 'BHXH Cơ sở Hậu Nghĩa Phụ', is_active: true },
];

const sortedAsc = [...agencies].sort((a, b) => compareAgencyCodes(a, b, 'asc'));

// Inactive should be at end
assert.equal(sortedAsc[sortedAsc.length - 1].agency_code, '00123');

// Active should be sorted by numeric code
const activeCodes = sortedAsc.filter(a => a.is_active).map(a => a.agency_code);
assert.deepEqual(activeCodes, ['07901', '07902', '08003', '08008', '08008', '09200']);

// Same code should be sorted by name
const dups = sortedAsc.filter(a => a.agency_code === '08008');
assert.equal(dups[0].name, 'BHXH Cơ sở Hậu Nghĩa');
assert.equal(dups[1].name, 'BHXH Cơ sở Hậu Nghĩa Phụ');

// Test desc
const sortedDesc = [...agencies].filter(a => a.is_active).sort((a, b) => compareAgencyCodes(a, b, 'desc'));
assert.deepEqual(sortedDesc.map(a => a.agency_code), ['09200', '08008', '08008', '08003', '07902', '07901']);

console.log('✓ Tất cả kiểm thử sắp xếp mã cơ quan BHXH đều thành công!');
