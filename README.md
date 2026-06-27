# KhaliilSchool

Multi-tenant, multi-branch, multi-brand school management system.

Dev setup:
1. Install dependencies from the repo root: npm install
2. Ensure the API env file exists: apps/api/.env (defaults are already provided)
3. Run migrations: npm run prisma:migrate --workspace apps/api -- --name init
4. Seed data: npm run seed --workspace apps/api
5. Run dev servers: npm run dev

API: http://localhost:4000/api/health
Web: http://localhost:5173

Seeded accounts (change after first login):
- Super admin: super@khaliilschool.com / Admin@12345
- Platform staff: staff@khaliilschool.com / Staff@12345
- School admin: owner@khaliilschool.com / Owner@12345
- Branch admin: branch@khaliilschool.com / Branch@12345
- Admission: admission@khaliilschool.com / Admission@12345
- Accountant: accounts@khaliilschool.com / Accounts@12345
- Exam controller: exams@khaliilschool.com / Exams@12345
- Teacher: teacher@khaliilschool.com / Teacher@12345
- Parent: parent@khaliilschool.com / Parent@12345
- Student: student@khaliilschool.com / Student@12345
