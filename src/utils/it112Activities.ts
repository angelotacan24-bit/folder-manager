import type { WorkspaceFile } from '../types/workspace';
import activity01Content from '../assets/it112/activity01_electric_bill.txt?raw';
import activity02Content from '../assets/it112/activity02_weekly_savings.txt?raw';
import activity03Content from '../assets/it112/activity03_simple_interest.txt?raw';
import activity04Content from '../assets/it112/activity04_student_information.txt?raw';
import activity05Content from '../assets/it112/activity05_student_final_grade.txt?raw';
import activity06Content from '../assets/it112/activity06_workshop_registration.txt?raw';
import activity07Content from '../assets/it112/activity07_positive_negative_zero.txt?raw';
import activity08Content from '../assets/it112/activity08_grade_pass_fail.txt?raw';
import activity09Content from '../assets/it112/activity09_grade_pass_fail_copy.txt?raw';
import activity10Content from '../assets/it112/activity10_grade_remarks.txt?raw';
import activity11Content from '../assets/it112/activity11_calculator_if_else.txt?raw';
import activity12Content from '../assets/it112/activity12_calculator_switch.txt?raw';
import activity13Content from '../assets/it112/activity13_loop_evens_while.txt?raw';
import activity14Content from '../assets/it112/activity14_loop_evens_do_while.txt?raw';
import activity15Content from '../assets/it112/activity15_loop_countdown_for.txt?raw';
import activity16Content from '../assets/it112/activity16_loop_countdown_do_while.txt?raw';
import activity17Content from '../assets/it112/activity17_loop_hello_world.txt?raw';
import activity18Content from '../assets/it112/activity18_employee_bonus.txt?raw';
import activity19Content from '../assets/it112/activity19_employee_bonus_copy.txt?raw';
import activity20Content from '../assets/it112/activity20_water_bill.txt?raw';
import indexContent from '../assets/it112/index.txt?raw';

function byteLength(text: string): number {
  try {
    return new TextEncoder().encode(text).length;
  } catch {
    return text.length;
  }
}

function makeLockedActivity(
  id: number,
  fileName: string,
  content: string,
  timestamp: string,
  language: string = 'c'
): WorkspaceFile {
  return {
    id,
    file_name: fileName,
    file_type: 'code',
    language,
    subject: 'IT112',
    file_size: byteLength(content),
    mime_type: language === 'c' ? 'text/x-c' : 'text/plain',
    source_device: 'Built-in Activity',
    isBuiltIn: true,
    isReadOnly: true,
    content,
    created_at: timestamp,
    updated_at: timestamp,
  };
}

export const IT112_LOCKED_BUILT_IN_FILES: WorkspaceFile[] = [
  makeLockedActivity(301, 'activity01_electric_bill.c', activity01Content, '2026-10-21T08:00:00.000Z'),
  makeLockedActivity(302, 'activity02_weekly_savings.c', activity02Content, '2026-10-20T08:00:00.000Z'),
  makeLockedActivity(303, 'activity03_simple_interest.c', activity03Content, '2026-10-19T08:00:00.000Z'),
  makeLockedActivity(304, 'activity04_student_information.c', activity04Content, '2026-10-18T08:00:00.000Z'),
  makeLockedActivity(305, 'activity05_student_final_grade.c', activity05Content, '2026-10-17T08:00:00.000Z'),
  makeLockedActivity(306, 'activity06_workshop_registration.c', activity06Content, '2026-10-16T08:00:00.000Z'),
  makeLockedActivity(307, 'activity07_positive_negative_zero.c', activity07Content, '2026-10-15T08:00:00.000Z'),
  makeLockedActivity(308, 'activity08_grade_pass_fail.c', activity08Content, '2026-10-14T08:00:00.000Z'),
  makeLockedActivity(309, 'activity09_grade_pass_fail_copy.c', activity09Content, '2026-10-13T08:00:00.000Z'),
  makeLockedActivity(310, 'activity10_grade_remarks.c', activity10Content, '2026-10-12T08:00:00.000Z'),
  makeLockedActivity(311, 'activity11_calculator_if_else.c', activity11Content, '2026-10-11T08:00:00.000Z'),
  makeLockedActivity(312, 'activity12_calculator_switch.c', activity12Content, '2026-10-10T08:00:00.000Z'),
  makeLockedActivity(313, 'activity13_loop_evens_while.c', activity13Content, '2026-10-09T08:00:00.000Z'),
  makeLockedActivity(314, 'activity14_loop_evens_do_while.c', activity14Content, '2026-10-08T08:00:00.000Z'),
  makeLockedActivity(315, 'activity15_loop_countdown_for.c', activity15Content, '2026-10-07T08:00:00.000Z'),
  makeLockedActivity(316, 'activity16_loop_countdown_do_while.c', activity16Content, '2026-10-06T08:00:00.000Z'),
  makeLockedActivity(317, 'activity17_loop_hello_world.c', activity17Content, '2026-10-05T08:00:00.000Z'),
  makeLockedActivity(318, 'activity18_employee_bonus.c', activity18Content, '2026-10-04T08:00:00.000Z'),
  makeLockedActivity(319, 'activity19_employee_bonus_copy.c', activity19Content, '2026-10-03T08:00:00.000Z'),
  makeLockedActivity(320, 'activity20_water_bill.c', activity20Content, '2026-10-02T08:00:00.000Z'),
  makeLockedActivity(321, 'index.txt', indexContent, '2026-10-01T08:00:00.000Z', 'plaintext'),
];

export const IT112_LOCKED_IDS = new Set<number>(IT112_LOCKED_BUILT_IN_FILES.map((f) => f.id));
