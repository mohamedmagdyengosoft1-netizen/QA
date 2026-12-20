// Engosoft's real team (Dec 2026) — the directory a fresh install starts with.
// Targets, emails and QA owners are managed afterwards from the Admin Panel.
// (The public demo is built with an empty copy of this file.)
import type { AgentTarget, QATarget } from '../types';

export const TEAM_AGENTS: AgentTarget[] = [
  {"id": "qm-mohamed-magdy", "name": "Mohamed Magdy", "email": "mohamed.magdy@engosoft.com", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "quality", "titleId": "t_quality_manager", "department": ""},
    {"id": "qa-martin-isaac", "name": "Martin Isaac", "email": "martin.isaac@engosoft.com", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "quality", "titleId": "t_quality_specialist", "department": ""},
    {"id": "qa-seif-khaled", "name": "Seif Khaled", "email": "seif.khaled@engosoft.com", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "quality", "titleId": "t_quality_specialist", "department": ""},
    {"id": "tl-bahaa-ramadan", "name": "Bahaa Ramadan", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "leader", "titleId": "t_team_leader", "department": "dep_sales"},
    {"id": "tl-ahmed-saeed", "name": "Ahmed Saeed", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "leader", "titleId": "t_team_leader", "department": "dep_sales"},
    {"id": "tl-nader-aziz", "name": "Nader Aziz", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "leader", "titleId": "t_team_leader", "department": "dep_sales"},
    {"id": "tl-asmaa-fathy", "name": "Asmaa Fathy", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "leader", "titleId": "t_team_leader", "department": "dep_sales"},
    {"id": "agent-01", "name": "Sabrin Ebrahim Ali", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-bahaa-ramadan"},
    {"id": "agent-02", "name": "Basma kamal ali Ibrahim alroby", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-bahaa-ramadan"},
    {"id": "agent-03", "name": "Mr.Mohamad Abdullah Mohamad Mohsen", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-bahaa-ramadan"},
    {"id": "agent-04", "name": "Menna Tullah Mustafa Ali Mustafa", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-bahaa-ramadan"},
    {"id": "agent-05", "name": "Eslam Khaled Abdelmonem", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-bahaa-ramadan"},
    {"id": "agent-06", "name": "Sherif Waleed Ahmed Mohamed", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-bahaa-ramadan"},
    {"id": "agent-07", "name": "Yasmin Gaber Farghaly", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-ahmed-saeed"},
    {"id": "agent-08", "name": "Hessein Mohamed Abdullah", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-ahmed-saeed"},
    {"id": "agent-09", "name": "Mustafa Reda Abdelglel", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-ahmed-saeed"},
    {"id": "agent-10", "name": "Mahmoud hassan elsayed amer", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-nader-aziz"},
    {"id": "agent-11", "name": "Dalia Mohamed Abdelfattah Ibrahim", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-nader-aziz"},
    {"id": "agent-12", "name": "Ahmed Ehab hosny ahmed", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-nader-aziz"},
    {"id": "agent-13", "name": "Mennatallah walid Mohamed Fathy", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-nader-aziz"},
    {"id": "agent-14", "name": "Hazem talaat", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-nader-aziz"},
    {"id": "agent-15", "name": "Ahmed Farouk Mohamed Mohamed", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-nader-aziz"},
    {"id": "agent-16", "name": "Ahmed El-Shiekh", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-nader-aziz"},
    {"id": "agent-17", "name": "Mohamed Sami Mahmoud Abdel Hamid", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-asmaa-fathy"},
    {"id": "agent-18", "name": "Mohamed Ehab Fathy", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-asmaa-fathy"},
    {"id": "agent-19", "name": "Abdullah Mohsen Abdul Hamid Saeed", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-asmaa-fathy"},
    {"id": "agent-20", "name": "Sara Abdullah Ahmed", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-ahmed-saeed"},
    {"id": "agent-21", "name": "Solaf Ali", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-nader-aziz"},
    {"id": "agent-22", "name": "Radwa Sameh", "email": "", "qaOwner": "", "monthlyTarget": 0, "weeklyTargets": [0, 0, 0, 0], "notes": "", "role": "agent", "titleId": "t_sales_agent", "department": "dep_sales", "teamLeaderId": "tl-ahmed-saeed"},
  ];

// QA team — also derived from the directory (title «Quality Specialist»).
export const TEAM_QA: QATarget[] = [
    { id: 'qm-mohamed-magdy', name: 'Mohamed Magdy', monthlyTarget: 0 },
    { id: 'qa-martin-isaac', name: 'Martin Isaac', monthlyTarget: 0 },
    { id: 'qa-seif-khaled', name: 'Seif Khaled', monthlyTarget: 0 },
  ];
