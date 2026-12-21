export const MANAGEMENT_ROLE_GROUPS = [
  { category: "Leadership & Administration", roles: ["Owner", "Co-owner", "Chairman", "President", "Vice President", "CEO", "Managing Director", "General Manager", "Sporting Director", "Technical Director", "Team Director", "Team Secretary", "Team Administrator", "Operations Manager", "Finance Manager", "Media & Communications Manager"] },
  { category: "Team Management", roles: ["Team Manager", "Assistant Team Manager", "Team Coordinator", "Player Liaison Officer"] },
  { category: "Coaching Staff", roles: ["Head Coach", "Assistant Coach", "Goalkeeper Coach", "Assistant Goalkeeper Coach", "Set-Piece Coach", "Fitness & Conditioning Coach", "Strength & Conditioning Coach", "Tactical Coach", "Technical Coach", "Youth / Academy Coach"] },
  { category: "Analysis & Recruitment", roles: ["Performance Analyst", "Match Analyst", "Data & Statistics Analyst", "Video Analyst", "Scouting Manager", "Recruitment Officer"] },
  { category: "Medical & Sports Science", roles: ["Team Doctor", "Physiotherapist", "Sports Scientist", "Sports Psychologist", "Nutritionist", "Rehabilitation Specialist"] },
  { category: "Other Support Staff", roles: ["Kit & Equipment Manager", "Logistics Coordinator", "Team Attendant", "Mentor", "Player Welfare Officer", "Volunteer", "Other"] },
] as const;

export const MANAGEMENT_ROLE_VALUES = [
  "Owner", "Co-owner", "Chairman", "President", "Vice President", "CEO", "Managing Director",
  "General Manager", "Sporting Director", "Technical Director", "Team Director", "Team Secretary",
  "Team Administrator", "Operations Manager", "Finance Manager", "Media & Communications Manager",
  "Team Manager", "Assistant Team Manager", "Team Coordinator", "Player Liaison Officer",
  "Head Coach", "Assistant Coach", "Goalkeeper Coach", "Assistant Goalkeeper Coach", "Set-Piece Coach",
  "Fitness & Conditioning Coach", "Strength & Conditioning Coach", "Tactical Coach", "Technical Coach",
  "Youth / Academy Coach", "Performance Analyst", "Match Analyst", "Data & Statistics Analyst",
  "Video Analyst", "Scouting Manager", "Recruitment Officer", "Team Doctor", "Physiotherapist", "Sports Scientist",
  "Sports Psychologist", "Nutritionist", "Rehabilitation Specialist", "Kit & Equipment Manager",
  "Logistics Coordinator", "Team Attendant", "Mentor", "Player Welfare Officer", "Volunteer", "Other",
] as const;
export type ManagementRoleValue = (typeof MANAGEMENT_ROLE_VALUES)[number];
