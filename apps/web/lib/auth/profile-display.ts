import type { Profile } from './roles.ts';

const departments = { sales:'Sales', design:'Design', production:'Production', logistics:'Logistics', operations:'Operations' };
const authorities = { junior_employee:'', senior_employee:'Senior', junior_manager:'Manager', senior_manager:'Senior Manager', director:'Director' };
const roles = { owner:'Owner', admin:'Administrator', staff:'Staff', customer:'Customer' };
export function departmentLabel(department:Profile['department']) { return department ? departments[department] : 'Not assigned'; }
export function roleLabel(role:Profile['role']) { return roles[role]; }
export function teamLabel(profile:Pick<Profile,'department'|'authority_level'|'role'>) {
  const level=authorities[profile.authority_level];
  return profile.department ? [departments[profile.department],level].filter(Boolean).join(' ') : level || roleLabel(profile.role);
}
