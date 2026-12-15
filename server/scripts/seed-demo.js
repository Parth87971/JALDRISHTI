import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';
import { connectDB, disconnectDB } from '../src/config/db.js';
import { User } from '../src/models/User.js';
import { Location } from '../src/models/Location.js';
import { Issue } from '../src/models/Issue.js';
import { Comment } from '../src/models/Comment.js';
import { StatusHistory } from '../src/models/StatusHistory.js';
import { ROLES } from '../src/utils/constants.js';
import { env } from '../src/config/env.js';
import { seedWards } from './seed-wards.js';

const BCRYPT_COST = 12;

/**
 * Idempotently seed demo citizens, issues, comments, and status history entries.
 */
export async function seedDemo() {
  if (env.isProd) {
    throw new Error('Demo data seeding is disabled in production.');
  }

  await seedWards();
  const wards = await Location.find({ isActive: true }).sort({ code: 1 });
  const wardByCode = new Map(wards.map((ward) => [ward.code, ward]));

  const demoPasswordHash = await bcrypt.hash('CitizenDemo123', BCRYPT_COST);

  const citizenSpecs = [
    {
      name: 'Aarav Kulkarni',
      email: 'aarav.citizen@jaldrishti.demo',
      wardCode: 'W-01',
    },
    {
      name: 'Meera Deshmukh',
      email: 'meera.citizen@jaldrishti.demo',
      wardCode: 'W-02',
    },
  ];

  const citizens = [];
  for (const spec of citizenSpecs) {
    let user = await User.findOne({ email: spec.email });
    if (!user) {
      user = await User.create({
        name: spec.name,
        email: spec.email,
        passwordHash: demoPasswordHash,
        role: ROLES.CITIZEN,
        wardId: wardByCode.get(spec.wardCode)?._id || null,
        isActive: true,
      });
    }
    citizens.push(user);
  }

  const demoAdminEmail = 'triage.admin@jaldrishti.demo';
  let demoAdmin = await User.findOne({ email: demoAdminEmail });
  if (!demoAdmin) {
    demoAdmin = await User.create({
      name: 'Ward Officer',
      email: demoAdminEmail,
      passwordHash: demoPasswordHash,
      role: ROLES.ADMIN,
      isActive: true,
    });
  }

  const DAY_MS = 24 * 60 * 60 * 1000;
  const HOUR_MS = 60 * 60 * 1000;
  const now = Date.now();
  const monthsAgo = (n, dayOffset = 0) => {
    const d = new Date(now);
    d.setMonth(d.getMonth() - n);
    d.setDate(Math.max(2, Math.min(26, d.getDate() - dayOffset)));
    return d;
  };

  const issueSpecs = [
    {
      ticketId: 'JD-DEMO-0001',
      title: 'Main distribution pipe leakage near JM Road',
      category: 'leakage',
      severity: 'high',
      status: 'in_progress',
      description:
        'Continuous pressurized water leakage from an underground valve chamber causing road puddle.',
      coordinates: [73.8465, 18.5285],
      address: 'Near Balgandharva Chowk, Shivajinagar',
      wardCode: 'W-01',
      reporter: citizens[0],
      createdAt: new Date(now - 3 * DAY_MS),
      comment: 'Crew dispatched to isolate the valve and inspect the joint.',
    },
    {
      ticketId: 'JD-DEMO-0002',
      title: 'Turbid tap water reported in Lane 4',
      category: 'contamination',
      severity: 'high',
      status: 'pending',
      description:
        'Morning municipal supply has noticeable brown sediment and metallic odor across 6 homes.',
      coordinates: [73.8065, 18.5082],
      address: 'Paud Road Lane 4, Kothrud',
      wardCode: 'W-02',
      reporter: citizens[1],
      createdAt: new Date(now - 1 * DAY_MS),
    },
    {
      ticketId: 'JD-DEMO-0003',
      title: 'Low water pressure during evening supply window',
      category: 'shortage',
      severity: 'medium',
      status: 'resolved',
      description:
        'Upper floor overhead tanks are not filling due to drop in supply pressure since Tuesday.',
      coordinates: [73.808, 18.5572],
      address: 'ITI Road, Aundh',
      wardCode: 'W-03',
      reporter: citizens[0],
      resolutionNote: 'Pressure-reducing valve recalibrated and airlock cleared.',
      createdAt: new Date(now - 5 * DAY_MS),
      resolvedAt: new Date(now - 2 * DAY_MS),
      comment: 'Supply pressure restored to normal levels after valve servicing.',
    },
    {
      ticketId: 'JD-DEMO-0004',
      title: 'Stormwater drain overflow flooding junction',
      category: 'flooding',
      severity: 'medium',
      status: 'pending',
      description:
        'Blocked roadside grate causing standing water across pedestrian crossing after rain.',
      coordinates: [73.9135, 18.567],
      address: 'Datta Mandir Chowk, Viman Nagar',
      wardCode: 'W-05',
      reporter: citizens[1],
      createdAt: new Date(now - 9 * DAY_MS),
    },
    {
      ticketId: 'JD-DEMO-0005',
      title: 'Broken service saddle on feeder line near Baner Road',
      category: 'leakage',
      severity: 'high',
      status: 'resolved',
      description:
        'Continuous stream escaping around residential meter pit and pooling along footpath.',
      coordinates: [73.7885, 18.5588],
      address: 'Baner Phata, Baner',
      wardCode: 'W-04',
      reporter: citizens[0],
      resolutionNote: 'Replaced brass saddle clamp and pressure-tested joint.',
      createdAt: monthsAgo(1, 3),
      resolvedAt: new Date(monthsAgo(1, 3).getTime() + 34 * HOUR_MS),
    },
    {
      ticketId: 'JD-DEMO-0006',
      title: 'Intermittent supply drop in Hadapsar Sector 3',
      category: 'shortage',
      severity: 'medium',
      status: 'resolved',
      description:
        'Morning distribution lasted only 25 minutes instead of scheduled 90-minute cycle.',
      coordinates: [73.9265, 18.5089],
      address: 'Magarpatta Road, Hadapsar',
      wardCode: 'W-06',
      reporter: citizens[1],
      resolutionNote: 'Cleared sediment screen at booster pump intake.',
      createdAt: monthsAgo(1, 10),
      resolvedAt: new Date(monthsAgo(1, 10).getTime() + 52 * HOUR_MS),
    },
    {
      ticketId: 'JD-DEMO-0007',
      title: 'Chlorine odor spike and cloudy water in morning cycle',
      category: 'contamination',
      severity: 'high',
      status: 'resolved',
      description:
        'Multiple households reported strong chemical smell and fine white turbidity.',
      coordinates: [73.849, 18.5322],
      address: 'Model Colony, Shivajinagar',
      wardCode: 'W-01',
      reporter: citizens[0],
      resolutionNote: 'Flushed dead-end main and verified chlorine residual at 0.3 ppm.',
      createdAt: monthsAgo(2, 4),
      resolvedAt: new Date(monthsAgo(2, 4).getTime() + 18 * HOUR_MS),
    },
    {
      ticketId: 'JD-DEMO-0008',
      title: 'Waterlogging near Karve Statue bus stop',
      category: 'flooding',
      severity: 'medium',
      status: 'resolved',
      description:
        'Overflow from damaged chamber lid flooding slow-moving traffic lane.',
      coordinates: [73.8145, 18.5045],
      address: 'Karve Road, Kothrud',
      wardCode: 'W-02',
      reporter: citizens[1],
      resolutionNote: 'Cleared silt trap and sealed chamber collar.',
      createdAt: monthsAgo(2, 12),
      resolvedAt: new Date(monthsAgo(2, 12).getTime() + 44 * HOUR_MS),
    },
    {
      ticketId: 'JD-DEMO-0009',
      title: 'No supply in high-elevation lane off Parihar Chowk',
      category: 'shortage',
      severity: 'low',
      status: 'resolved',
      description:
        'Tail-end homes received trickle flow during evening schedule.',
      coordinates: [73.8068, 18.5612],
      address: 'Parihar Chowk, Aundh',
      wardCode: 'W-03',
      reporter: citizens[0],
      resolutionNote: 'Balanced zone sluice valve opening by 15%.',
      createdAt: monthsAgo(3, 5),
      resolvedAt: new Date(monthsAgo(3, 5).getTime() + 28 * HOUR_MS),
    },
    {
      ticketId: 'JD-DEMO-0010',
      title: 'Underground hydrant leak at Symbiosis Road',
      category: 'leakage',
      severity: 'medium',
      status: 'resolved',
      description:
        'Seepage visible through asphalt seam next to fire hydrant box.',
      coordinates: [73.9082, 18.5655],
      address: 'Symbiosis Road, Viman Nagar',
      wardCode: 'W-05',
      reporter: citizens[1],
      resolutionNote: 'Repacked hydrant gland and restored tarmac patch.',
      createdAt: monthsAgo(3, 14),
      resolvedAt: new Date(monthsAgo(3, 14).getTime() + 64 * HOUR_MS),
    },
    {
      ticketId: 'JD-DEMO-0011',
      title: 'Drainage backflow near Balewadi High Street approach',
      category: 'flooding',
      severity: 'high',
      status: 'in_progress',
      description:
        'Surcharged stormwater culvert causing pooling outside apartment gate.',
      coordinates: [73.7812, 18.5635],
      address: 'High Street Link, Baner',
      wardCode: 'W-04',
      reporter: citizens[0],
      createdAt: monthsAgo(4, 2),
      comment: 'Jetting crew scheduled for culvert desilting.',
    },
    {
      ticketId: 'JD-DEMO-0012',
      title: 'Rusty discoloration after overnight line maintenance',
      category: 'contamination',
      severity: 'low',
      status: 'resolved',
      description:
        'Initial 10 minutes of morning supply carried iron sediment.',
      coordinates: [73.9312, 18.5045],
      address: 'Gadital, Hadapsar',
      wardCode: 'W-06',
      reporter: citizens[1],
      resolutionNote: 'Opened scour valve for 20 minutes until turbidity cleared.',
      createdAt: monthsAgo(4, 11),
      resolvedAt: new Date(monthsAgo(4, 11).getTime() + 14 * HOUR_MS),
    },
    {
      ticketId: 'JD-DEMO-0013',
      title: 'Air-valve spitting water near University Circle',
      category: 'leakage',
      severity: 'low',
      status: 'resolved',
      description:
        'Kinetic air valve failing to seat fully at start of pumping cycle.',
      coordinates: [73.8295, 18.5418],
      address: 'Ganeshkhind Road, Shivajinagar',
      wardCode: 'W-01',
      reporter: citizens[0],
      resolutionNote: 'Replaced worn float seal inside air-release valve.',
      createdAt: monthsAgo(5, 6),
      resolvedAt: new Date(monthsAgo(5, 6).getTime() + 22 * HOUR_MS),
    },
    {
      ticketId: 'JD-DEMO-0014',
      title: 'Evening pressure drop on DP Road residential stretch',
      category: 'shortage',
      severity: 'medium',
      status: 'pending',
      description:
        'Recurring low flow reported by 4 housing societies since last week.',
      coordinates: [73.8125, 18.511],
      address: 'DP Road, Kothrud',
      wardCode: 'W-02',
      reporter: citizens[1],
      createdAt: new Date(now - 8 * DAY_MS),
    },
  ];

  let issuesCreated = 0;
  let issuesExisting = 0;

  for (const spec of issueSpecs) {
    const existingIssue = await Issue.findOne({ ticketId: spec.ticketId });
    if (existingIssue) {
      issuesExisting += 1;
      continue;
    }

    const ward = wardByCode.get(spec.wardCode) || null;
    const issue = await Issue.create({
      ticketId: spec.ticketId,
      title: spec.title,
      category: spec.category,
      severity: spec.severity,
      status: spec.status,
      description: spec.description,
      location: { type: 'Point', coordinates: spec.coordinates },
      address: spec.address,
      wardId: ward?._id || null,
      wardName: ward?.name || 'Unassigned',
      reporterId: spec.reporter._id,
      upvotedBy: [citizens[0]._id],
      upvoteCount: 1,
      resolutionNote: spec.resolutionNote || '',
      resolvedAt: spec.resolvedAt || null,
      ...(spec.createdAt ? { createdAt: spec.createdAt, updatedAt: spec.resolvedAt || spec.createdAt } : {}),
    });

    await StatusHistory.create({
      issueId: issue._id,
      fromStatus: null,
      toStatus: 'pending',
      changedBy: spec.reporter._id,
      note: 'Issue submitted by citizen',
    });

    if (spec.status === 'in_progress' || spec.status === 'resolved') {
      await StatusHistory.create({
        issueId: issue._id,
        fromStatus: 'pending',
        toStatus: 'in_progress',
        changedBy: demoAdmin._id,
        note: 'Assigned to ward maintenance team',
      });
    }

    if (spec.status === 'resolved') {
      await StatusHistory.create({
        issueId: issue._id,
        fromStatus: 'in_progress',
        toStatus: 'resolved',
        changedBy: demoAdmin._id,
        note: spec.resolutionNote || 'Issue resolved',
      });
    }

    if (spec.comment) {
      await Comment.create({
        issueId: issue._id,
        authorId: demoAdmin._id,
        body: spec.comment,
        isAdminReply: true,
      });
    }

    issuesCreated += 1;
  }

  return {
    wardsCount: wards.length,
    issuesCreated,
    issuesExisting,
  };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  if (env.isProd) {
    console.error('[seed:demo] Demo data seeding is disabled in production.');
    process.exitCode = 1;
  } else {
    connectDB()
      .then(() => seedDemo())
      .then((summary) => {
        console.log(
          `[seed:demo] Wards: ${summary.wardsCount}, Issues created: ${summary.issuesCreated}, Existing: ${summary.issuesExisting}`
        );
      })
      .catch((err) => {
        console.error('[seed:demo] Failed:', err.message);
        process.exitCode = 1;
      })
      .finally(() => disconnectDB());
  }
}
