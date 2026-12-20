import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

// pure helpers for the in-browser demo API (diffs for the audit log); unused by the real server
import { diffConfig, evalSummary, summarizeChanges } from './utils/audit';
(window as unknown as { __engosoftAudit: unknown }).__engosoftAudit = { diffConfig, evalSummary, summarizeChanges };
// the same permission rules as the real server, so the demo can "sign in as" anyone
import { assignedAgents, autoAssignQa, jobTitles, lockPerms, titleOf, titlePerms } from './utils/people';
(window as unknown as { __engosoftPeople: unknown }).__engosoftPeople = { assignedAgents, autoAssignQa, jobTitles, lockPerms, titleOf, titlePerms };
// the same Coaching Tracking rules as the server
import { addWorkHours, applyEvaluation, reapplyEvaluation, removeEvaluation, scopeCases, TRIGGER_LABEL } from './utils/coaching';
(window as unknown as { __engosoftCoaching: unknown }).__engosoftCoaching = { addWorkHours, applyEvaluation, reapplyEvaluation, removeEvaluation, scopeCases, TRIGGER_LABEL };
// …and the same KPI calculation (for the demo's read-only HR link)
import { kpiWeights, monthScores, periodOptions, periodScores } from './utils/kpis';
import { mergeWithDefaultConfig } from './services/sheetService';
(window as unknown as { __engosoftKpis: unknown }).__engosoftKpis = { kpiWeights, monthScores, periodOptions, periodScores, mergeWithDefaultConfig };

import { SharedKpisPage, shareTokenFromUrl } from './components/SharedKpisPage';

// a read-only KPI link for HR opens only that page — no sign-in, nothing else of the system
// (the HR-view demo build sets __ENGOSOFT_HR_DEMO so it always opens on this page)
const shareToken = shareTokenFromUrl() || ((window as unknown as { __ENGOSOFT_HR_DEMO?: boolean }).__ENGOSOFT_HR_DEMO ? 'demo-hr-view-0000000000' : null);
createRoot(document.getElementById('root')!).render(shareToken ? <SharedKpisPage token={shareToken} /> : <App />);
