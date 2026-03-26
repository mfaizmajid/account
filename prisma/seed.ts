import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Memulakan proses seed database...\n');

  // Create company
  const company = await prisma.company.upsert({
    where: { email: 'syarikat@contoh.com' },
    update: {},
    create: {
      name: 'Syarikat Contoh Sdn Bhd',
      email: 'syarikat@contoh.com',
      phone: '+60312345678',
      address: 'No. 1, Jalan Utama',
      city: 'Kuala Lumpur',
      state: 'Wilayah Persekutuan',
      country: 'Malaysia',
      postcode: '50000',
      website: 'https://contoh.com',
      registrationNo: '123456-A',
    },
  });
  console.log(`[OK] Syarikat: ${company.name}`);

  // Create departments
  const deptHR = await prisma.department.upsert({
    where: { id: 'dept-hr-001' },
    update: {},
    create: {
      id: 'dept-hr-001',
      name: 'Sumber Manusia',
      description: 'Bahagian pengurusan sumber manusia',
      companyId: company.id,
    },
  });

  const deptIT = await prisma.department.upsert({
    where: { id: 'dept-it-001' },
    update: {},
    create: {
      id: 'dept-it-001',
      name: 'Teknologi Maklumat',
      description: 'Bahagian IT dan pembangunan sistem',
      companyId: company.id,
    },
  });

  const deptFinance = await prisma.department.upsert({
    where: { id: 'dept-fin-001' },
    update: {},
    create: {
      id: 'dept-fin-001',
      name: 'Kewangan',
      description: 'Bahagian kewangan dan akaun',
      companyId: company.id,
    },
  });

  const deptOps = await prisma.department.upsert({
    where: { id: 'dept-ops-001' },
    update: {},
    create: {
      id: 'dept-ops-001',
      name: 'Operasi',
      description: 'Bahagian operasi syarikat',
      companyId: company.id,
    },
  });
  console.log(`[OK] 4 Jabatan dicipta`);

  // Hash password helper
  const hash = (pwd: string) => bcrypt.hash(pwd, 12);

  // Super Admin
  const superAdmin = await prisma.user.upsert({
    where: { email: 'superadmin@contoh.com' },
    update: {},
    create: {
      email: 'superadmin@contoh.com',
      password: await hash('Admin@1234'),
      firstName: 'Super',
      lastName: 'Admin',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      companyId: company.id,
      position: 'Super Administrator',
    },
  });
  console.log(`[OK] Super Admin: ${superAdmin.email} / Admin@1234`);

  // Admin
  const admin = await prisma.user.upsert({
    where: { email: 'admin@contoh.com' },
    update: {},
    create: {
      email: 'admin@contoh.com',
      password: await hash('Admin@1234'),
      firstName: 'Ahmad',
      lastName: 'Farid',
      phone: '+60123456789',
      role: 'ADMIN',
      status: 'ACTIVE',
      emailVerified: true,
      companyId: company.id,
      departmentId: deptHR.id,
      position: 'Pengurus HR',
      employeeId: 'EMP-001',
      joinDate: new Date('2020-01-15'),
    },
  });
  console.log(`[OK] Admin: ${admin.email} / Admin@1234`);

  // Managers
  const managerIT = await prisma.user.upsert({
    where: { email: 'pengurus.it@contoh.com' },
    update: {},
    create: {
      email: 'pengurus.it@contoh.com',
      password: await hash('Manager@1234'),
      firstName: 'Razif',
      lastName: 'Azman',
      phone: '+60123456790',
      role: 'MANAGER',
      status: 'ACTIVE',
      emailVerified: true,
      companyId: company.id,
      departmentId: deptIT.id,
      position: 'Pengurus IT',
      employeeId: 'EMP-002',
      joinDate: new Date('2021-03-01'),
    },
  });

  const managerFinance = await prisma.user.upsert({
    where: { email: 'pengurus.kewangan@contoh.com' },
    update: {},
    create: {
      email: 'pengurus.kewangan@contoh.com',
      password: await hash('Manager@1234'),
      firstName: 'Nurul',
      lastName: 'Huda',
      phone: '+60123456791',
      role: 'MANAGER',
      status: 'ACTIVE',
      emailVerified: true,
      companyId: company.id,
      departmentId: deptFinance.id,
      position: 'Pengurus Kewangan',
      employeeId: 'EMP-003',
      joinDate: new Date('2021-06-15'),
    },
  });
  console.log(`[OK] 2 Pengurus dicipta`);

  // Assign department managers
  await prisma.department.update({
    where: { id: deptIT.id },
    data: { managerId: managerIT.id },
  });
  await prisma.department.update({
    where: { id: deptFinance.id },
    data: { managerId: managerFinance.id },
  });
  await prisma.department.update({
    where: { id: deptHR.id },
    data: { managerId: admin.id },
  });

  // Employees
  const employees = [
    {
      email: 'ali.hassan@contoh.com',
      firstName: 'Ali',
      lastName: 'Hassan',
      departmentId: deptIT.id,
      position: 'Pembangun Perisian',
      employeeId: 'EMP-004',
    },
    {
      email: 'siti.aisyah@contoh.com',
      firstName: 'Siti',
      lastName: 'Aisyah',
      departmentId: deptIT.id,
      position: 'Juruanalisis Sistem',
      employeeId: 'EMP-005',
    },
    {
      email: 'mohd.hafiz@contoh.com',
      firstName: 'Mohd',
      lastName: 'Hafiz',
      departmentId: deptFinance.id,
      position: 'Akauntan',
      employeeId: 'EMP-006',
    },
    {
      email: 'farah.nadia@contoh.com',
      firstName: 'Farah',
      lastName: 'Nadia',
      departmentId: deptHR.id,
      position: 'Pegawai HR',
      employeeId: 'EMP-007',
    },
    {
      email: 'zulkifli.omar@contoh.com',
      firstName: 'Zulkifli',
      lastName: 'Omar',
      departmentId: deptOps.id,
      position: 'Pengurus Operasi',
      employeeId: 'EMP-008',
    },
  ];

  for (const emp of employees) {
    await prisma.user.upsert({
      where: { email: emp.email },
      update: {},
      create: {
        ...emp,
        password: await hash('Employee@1234'),
        role: 'EMPLOYEE',
        status: 'ACTIVE',
        emailVerified: true,
        companyId: company.id,
        joinDate: new Date('2022-01-01'),
      },
    });
  }
  console.log(`[OK] ${employees.length} Pekerja dicipta`);

  console.log('\n========================================');
  console.log('  Seed berjaya diselesaikan!');
  console.log('========================================');
  console.log('\nAkaun untuk Log Masuk:');
  console.log('  Super Admin : superadmin@contoh.com / Admin@1234');
  console.log('  Admin       : admin@contoh.com / Admin@1234');
  console.log('  Pengurus    : pengurus.it@contoh.com / Manager@1234');
  console.log('  Pekerja     : ali.hassan@contoh.com / Employee@1234');
  console.log('========================================\n');
}

main()
  .catch((e) => {
    console.error('Ralat semasa seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
