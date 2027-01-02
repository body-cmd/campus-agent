import { mountTimetable } from './static/timetable.js';
import { plannerStore } from './static/planner-store.js';

mountTimetable(document.querySelector('#timetable'), plannerStore(localStorage, 'gdut', 'timetable'));
