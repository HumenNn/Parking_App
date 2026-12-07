const ParkingSpace = require('./parkingspace');

const EMPTY_STATS = Object.freeze({ occupied: 0, paid: 0, due: 0 });

function accountAgeDays(createdAt, now = Date.now()) {
  const timestamp = createdAt?.getTime();
  return Number.isFinite(timestamp) ? Math.max(0, Math.floor((now - timestamp) / 86_400_000)) : null;
}

async function accountStats(owner) {
  const activeOwner = '$occupiedBy.userId';
  const historyOwner = '$$entry.userId';
  const history = { $ifNull: ['$history', []] };
  const pipeline = [];
  if (owner) {
    pipeline.push({ $match: { $or: [{ 'occupiedBy.userId': owner }, { 'history.userId': owner }] } });
  }

  pipeline.push(
    {
      $project: {
        entries: {
          $concatArrays: [
            { $cond: [
              owner ? { $eq: [activeOwner, owner] } : { $ifNull: [activeOwner, false] },
              [{ owner: activeOwner, occupied: 1 }],
              [],
            ] },
            { $map: {
              input: { $filter: {
                input: history,
                as: 'entry',
                cond: owner ? { $eq: [historyOwner, owner] } : { $ifNull: [historyOwner, false] },
              } },
              as: 'entry',
              in: { owner: historyOwner, total: '$$entry.totalPrice', paidAt: '$$entry.paidAt', due: '$$entry.paymentDue' },
            } },
          ],
        },
      },
    },
    { $unwind: '$entries' },
    {
      $group: {
        _id: '$entries.owner',
        occupied: { $sum: '$entries.occupied' },
        paid: { $sum: { $cond: [{ $ifNull: ['$entries.paidAt', false] }, '$entries.total', 0] } },
        due: { $sum: { $cond: [
          { $and: [{ $eq: ['$entries.due', true] }, { $not: [{ $ifNull: ['$entries.paidAt', false] }] }] },
          '$entries.total',
          0,
        ] } },
      },
    },
  );
  const rows = await ParkingSpace.aggregate(pipeline);
  return new Map(rows.map(({ _id, ...stats }) => [String(_id), stats]));
}

module.exports = { accountStats, accountAgeDays, EMPTY_STATS };
