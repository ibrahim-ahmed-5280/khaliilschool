import bcrypt from 'bcryptjs';
import { Prisma, PrismaClient, TenantRole } from '@prisma/client';

const prisma = new PrismaClient();

async function upsertUser(input: {
  email: string;
  firstName: string;
  lastName: string;
  password: string;
  phone?: string;
}) {
  const passwordHash = await bcrypt.hash(input.password, 10);
  return prisma.user.upsert({
    where: { email: input.email },
    update: {
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      passwordHash,
    },
    create: {
      email: input.email,
      firstName: input.firstName,
      lastName: input.lastName,
      phone: input.phone,
      passwordHash,
    },
  });
}

async function main() {
  const superAdmin = await upsertUser({
    email: 'super@khaliilschool.com',
    firstName: 'Super',
    lastName: 'Admin',
    password: 'Admin@12345',
  });

  const platformStaff = await upsertUser({
    email: 'staff@khaliilschool.com',
    firstName: 'Platform',
    lastName: 'Staff',
    password: 'Staff@12345',
  });

  await prisma.platformRoleAssignment.createMany({
    data: [
      { userId: superAdmin.id, role: 'SUPER_ADMIN' },
      { userId: platformStaff.id, role: 'PLATFORM_STAFF' },
    ],
    skipDuplicates: true,
  });

  const tenant = await prisma.tenant.upsert({
    where: { code: 'khaliil' },
    update: {
      name: 'Khaliil School',
      timezone: 'Africa/Mogadishu',
      currency: 'USD',
    },
    create: {
      name: 'Khaliil School',
      code: 'khaliil',
      timezone: 'Africa/Mogadishu',
      currency: 'USD',
    },
  });

  await prisma.tenantBrand.upsert({
    where: { tenantId: tenant.id },
    update: {
      displayName: 'Khaliil School',
      primaryColor: '#0f2d24',
      secondaryColor: '#8dd0ff',
      accentColor: '#fbbf24',
      backgroundColor: '#f7f7f2',
      textColor: '#0c1512',
    },
    create: {
      tenantId: tenant.id,
      displayName: 'Khaliil School',
      primaryColor: '#0f2d24',
      secondaryColor: '#8dd0ff',
      accentColor: '#fbbf24',
      backgroundColor: '#f7f7f2',
      textColor: '#0c1512',
    },
  });

  const branch = await prisma.branch.upsert({
    where: {
      tenantId_code: { tenantId: tenant.id, code: 'MAIN' },
    },
    update: {
      name: 'Main Campus',
      address: 'Hodan District',
      phone: '+252 61 000 0000',
      email: 'main@khaliilschool.com',
      isActive: true,
    },
    create: {
      tenantId: tenant.id,
      name: 'Main Campus',
      code: 'MAIN',
      address: 'Hodan District',
      phone: '+252 61 000 0000',
      email: 'main@khaliilschool.com',
      isActive: true,
    },
  });

  const schoolAdmin = await upsertUser({
    email: 'owner@khaliilschool.com',
    firstName: 'School',
    lastName: 'Owner',
    password: 'Owner@12345',
  });

  const branchAdmin = await upsertUser({
    email: 'branch@khaliilschool.com',
    firstName: 'Branch',
    lastName: 'Admin',
    password: 'Branch@12345',
  });

  const admissionsOfficer = await upsertUser({
    email: 'admission@khaliilschool.com',
    firstName: 'Admission',
    lastName: 'Officer',
    password: 'Admission@12345',
  });

  const accountant = await upsertUser({
    email: 'accounts@khaliilschool.com',
    firstName: 'Accounts',
    lastName: 'Officer',
    password: 'Accounts@12345',
  });

  const examController = await upsertUser({
    email: 'exams@khaliilschool.com',
    firstName: 'Exam',
    lastName: 'Controller',
    password: 'Exams@12345',
  });

  const teacherUser = await upsertUser({
    email: 'teacher@khaliilschool.com',
    firstName: 'Tariq',
    lastName: 'Ismail',
    password: 'Teacher@12345',
  });

  const parentUser = await upsertUser({
    email: 'parent@khaliilschool.com',
    firstName: 'Ayaan',
    lastName: 'Hassan',
    password: 'Parent@12345',
  });

  const studentUser = await upsertUser({
    email: 'student@khaliilschool.com',
    firstName: 'Ibrahim',
    lastName: 'Ali',
    password: 'Student@12345',
  });

  await prisma.tenantUserRole.createMany({
    data: [
      { userId: schoolAdmin.id, tenantId: tenant.id, role: TenantRole.SCHOOL_ADMIN },
      { userId: branchAdmin.id, tenantId: tenant.id, branchId: branch.id, role: TenantRole.BRANCH_ADMIN },
      { userId: admissionsOfficer.id, tenantId: tenant.id, branchId: branch.id, role: TenantRole.ADMISSION },
      { userId: accountant.id, tenantId: tenant.id, branchId: branch.id, role: TenantRole.ACCOUNTANT },
      { userId: examController.id, tenantId: tenant.id, branchId: branch.id, role: TenantRole.EXAM_CONTROLLER },
      { userId: teacherUser.id, tenantId: tenant.id, branchId: branch.id, role: TenantRole.TEACHER },
      { userId: parentUser.id, tenantId: tenant.id, branchId: branch.id, role: TenantRole.PARENT },
      { userId: studentUser.id, tenantId: tenant.id, branchId: branch.id, role: TenantRole.STUDENT },
    ],
    skipDuplicates: true,
  });

  const academicYear = await prisma.academicYear.upsert({
    where: {
      tenantId_name: { tenantId: tenant.id, name: '2025/2026' },
    },
    update: {
      startsAt: new Date('2025-09-01'),
      endsAt: new Date('2026-06-30'),
      isCurrent: true,
    },
    create: {
      tenantId: tenant.id,
      name: '2025/2026',
      startsAt: new Date('2025-09-01'),
      endsAt: new Date('2026-06-30'),
      isCurrent: true,
    },
  });

  const classLevel = await prisma.classLevel.upsert({
    where: {
      tenantId_name: { tenantId: tenant.id, name: 'Dhexe' },
    },
    update: { sortOrder: 2 },
    create: {
      tenantId: tenant.id,
      name: 'Dhexe',
      sortOrder: 2,
    },
  });

  const classRoom = await prisma.classRoom.upsert({
    where: {
      tenantId_branchId_academicYearId_gradeCode_section: {
        tenantId: tenant.id,
        branchId: branch.id,
        academicYearId: academicYear.id,
        gradeCode: 'G7',
        section: 'A',
      },
    },
    update: {
      name: 'Grade 7 A',
      levelId: classLevel.id,
      gradeCode: 'G7',
      section: 'A',
      roomNumber: '27',
      capacity: 32,
    },
    create: {
      tenantId: tenant.id,
      branchId: branch.id,
      academicYearId: academicYear.id,
      levelId: classLevel.id,
      gradeCode: 'G7',
      section: 'A',
      roomNumber: '27',
      name: 'Grade 7 A',
      capacity: 32,
    },
  });

  const subject = await prisma.subject.upsert({
    where: { tenantId_code: { tenantId: tenant.id, code: 'MATH' } },
    update: { name: 'Mathematics', levelId: null },
    create: {
      tenantId: tenant.id,
      name: 'Mathematics',
      code: 'MATH',
      levelId: null,
    },
  });

  const teacher = await prisma.teacher.upsert({
    where: { userId: teacherUser.id },
    update: {
      tenantId: tenant.id,
      branchId: branch.id,
      firstName: teacherUser.firstName,
      lastName: teacherUser.lastName,
      email: teacherUser.email,
      staffNo: 'T-001',
    },
    create: {
      tenantId: tenant.id,
      branchId: branch.id,
      userId: teacherUser.id,
      firstName: teacherUser.firstName,
      lastName: teacherUser.lastName,
      email: teacherUser.email,
      staffNo: 'T-001',
    },
  });

  const parent = await prisma.parent.upsert({
    where: { userId: parentUser.id },
    update: {
      tenantId: tenant.id,
      firstName: parentUser.firstName,
      lastName: parentUser.lastName,
      phone: '+252 61 555 1100',
      email: parentUser.email,
    },
    create: {
      tenantId: tenant.id,
      userId: parentUser.id,
      firstName: parentUser.firstName,
      lastName: parentUser.lastName,
      phone: '+252 61 555 1100',
      email: parentUser.email,
    },
  });

  const student = await prisma.student.upsert({
    where: {
      tenantId_admissionNo: { tenantId: tenant.id, admissionNo: 'ADM-001' },
    },
    update: {
      branchId: branch.id,
      userId: studentUser.id,
      firstName: studentUser.firstName,
      lastName: studentUser.lastName,
      gender: 'MALE',
      status: 'ACTIVE',
    },
    create: {
      tenantId: tenant.id,
      branchId: branch.id,
      userId: studentUser.id,
      admissionNo: 'ADM-001',
      firstName: studentUser.firstName,
      lastName: studentUser.lastName,
      gender: 'MALE',
    },
  });

  await prisma.studentParent.createMany({
    data: [
      {
        studentId: student.id,
        parentId: parent.id,
        relationship: 'GUARDIAN',
        isPrimary: true,
      },
    ],
    skipDuplicates: true,
  });

  await prisma.enrollment.upsert({
    where: { studentId_academicYearId: { studentId: student.id, academicYearId: academicYear.id } },
    update: {
      classRoomId: classRoom.id,
      status: 'ACTIVE',
      startDate: new Date('2025-09-01'),
    },
    create: {
      studentId: student.id,
      classRoomId: classRoom.id,
      academicYearId: academicYear.id,
      status: 'ACTIVE',
      startDate: new Date('2025-09-01'),
    },
  });

  await prisma.teacherAssignment.createMany({
    data: [
      {
        teacherId: teacher.id,
        subjectId: subject.id,
        classRoomId: classRoom.id,
        academicYearId: academicYear.id,
      },
    ],
    skipDuplicates: true,
  });

  const periodOne =
    (await prisma.timetablePeriod.findFirst({
      where: { tenantId: tenant.id, branchId: branch.id, name: 'Period 1' },
    })) ??
    (await prisma.timetablePeriod.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        name: 'Period 1',
        startsAt: '08:00',
        endsAt: '08:45',
        sortOrder: 1,
      },
    }));

  const periodTwo =
    (await prisma.timetablePeriod.findFirst({
      where: { tenantId: tenant.id, branchId: branch.id, name: 'Period 2' },
    })) ??
    (await prisma.timetablePeriod.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        name: 'Period 2',
        startsAt: '08:50',
        endsAt: '09:35',
        sortOrder: 2,
      },
    }));

  const mondaySlotOne = await prisma.timetableEntry.findFirst({
    where: {
      tenantId: tenant.id,
      branchId: branch.id,
      academicYearId: academicYear.id,
      periodId: periodOne.id,
      weekday: 'MONDAY',
      OR: [{ classRoomId: classRoom.id }, { teacherId: teacher.id }],
    },
  });
  if (!mondaySlotOne) {
    await prisma.timetableEntry.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        academicYearId: academicYear.id,
        classRoomId: classRoom.id,
        subjectId: subject.id,
        teacherId: teacher.id,
        periodId: periodOne.id,
        weekday: 'MONDAY',
      },
    });
  }

  const mondaySlotTwo = await prisma.timetableEntry.findFirst({
    where: {
      tenantId: tenant.id,
      branchId: branch.id,
      academicYearId: academicYear.id,
      OR: [{ classRoomId: classRoom.id }, { teacherId: teacher.id }],
      periodId: periodTwo.id,
      weekday: 'WEDNESDAY',
    },
  });
  if (!mondaySlotTwo) {
    await prisma.timetableEntry.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        academicYearId: academicYear.id,
        classRoomId: classRoom.id,
        subjectId: subject.id,
        teacherId: teacher.id,
        periodId: periodTwo.id,
        weekday: 'WEDNESDAY',
      },
    });
  }

  const exam =
    (await prisma.exam.findFirst({
      where: { tenantId: tenant.id, branchId: branch.id, name: 'Midterm Exams' },
    })) ??
    (await prisma.exam.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        academicYearId: academicYear.id,
        name: 'Midterm Exams',
        startsAt: new Date('2026-02-10'),
        endsAt: new Date('2026-02-20'),
        status: 'PUBLISHED',
      },
    }));

  const examSubject = await prisma.examSubject.upsert({
    where: { examId_subjectId: { examId: exam.id, subjectId: subject.id } },
    update: { maxMarks: 100, passMarks: 45 },
    create: {
      examId: exam.id,
      subjectId: subject.id,
      maxMarks: 100,
      passMarks: 45,
    },
  });

  await prisma.examResult.upsert({
    where: {
      examSubjectId_studentId: {
        examSubjectId: examSubject.id,
        studentId: student.id,
      },
    },
    update: { marks: new Prisma.Decimal('78.5'), grade: 'B+', remarks: 'Solid progress' },
    create: {
      examSubjectId: examSubject.id,
      studentId: student.id,
      marks: new Prisma.Decimal('78.5'),
      grade: 'B+',
      remarks: 'Solid progress',
    },
  });

  const feeItem =
    (await prisma.feeItem.findFirst({
      where: { tenantId: tenant.id, name: 'Tuition Fee' },
    })) ??
    (await prisma.feeItem.create({
      data: {
        tenantId: tenant.id,
        name: 'Tuition Fee',
        amount: new Prisma.Decimal('1200.00'),
        frequency: 'TERM',
        academicYearId: academicYear.id,
      },
    }));

  const invoice =
    (await prisma.invoice.findFirst({
      where: { tenantId: tenant.id, studentId: student.id, status: 'ISSUED' },
    })) ??
    (await prisma.invoice.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        studentId: student.id,
        issueDate: new Date('2026-02-01'),
        dueDate: new Date('2026-02-15'),
        status: 'ISSUED',
        total: new Prisma.Decimal('1200.00'),
      },
    }));

  const invoiceLineExists = await prisma.invoiceLine.findFirst({
    where: { invoiceId: invoice.id },
  });
  if (!invoiceLineExists) {
    await prisma.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        feeItemId: feeItem.id,
        quantity: 1,
        amount: new Prisma.Decimal('1200.00'),
        description: 'Term 2 tuition',
      },
    });
  }

  const paymentExists = await prisma.payment.findFirst({ where: { invoiceId: invoice.id } });
  if (!paymentExists) {
    await prisma.payment.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        invoiceId: invoice.id,
        amount: new Prisma.Decimal('600.00'),
        method: 'CASH',
        paidAt: new Date('2026-02-05'),
        reference: 'RCPT-0001',
        receivedByUserId: accountant.id,
      },
    });

    await prisma.invoice.update({
      where: { id: invoice.id },
      data: { status: 'PARTIAL' },
    });
  }

  const starterPlan =
    (await prisma.subscriptionPlan.findFirst({ where: { code: 'STARTER' } })) ??
    (await prisma.subscriptionPlan.create({
        data: {
          name: 'Starter',
          code: 'STARTER',
          price: new Prisma.Decimal('49.00'),
          currency: 'USD',
          interval: 'MONTHLY',
          trialDays: 14,
          maxBranches: 3,
          maxStudents: 500,
          maxStaff: 80,
          isActive: true,
        },
    }));

  const activeSubscription = await prisma.tenantSubscription.findFirst({
    where: { tenantId: tenant.id, planId: starterPlan.id, status: 'ACTIVE' },
  });

  if (!activeSubscription) {
    await prisma.tenantSubscription.create({
      data: {
        tenantId: tenant.id,
        planId: starterPlan.id,
        status: 'ACTIVE',
        startsAt: new Date('2026-02-01'),
        autoRenew: true,
      },
    });
  }

  const admissionExists = await prisma.admissionApplication.findFirst({
    where: { tenantId: tenant.id, branchId: branch.id, firstName: 'Hodan', lastName: 'Nur' },
  });

  if (!admissionExists) {
    await prisma.admissionApplication.create({
      data: {
        tenantId: tenant.id,
        branchId: branch.id,
        firstName: 'Hodan',
        lastName: 'Nur',
        gender: 'FEMALE',
        dob: new Date('2013-05-12'),
        previousSchool: 'Darul Ilm Academy',
        status: 'REVIEWING',
      },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
