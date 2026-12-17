import { Request, Response } from 'express';
import { Table } from '../models/Table.model';

// GET /api/tables
export const getTables = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const tables = await Table.find({ restaurantId }).sort({ tableNumber: 1 });
  res.json(tables);
};

// POST /api/tables/bulk  (e.g., { "count": 10 } -> Table 1 to 10 banayega)
export const bulkCreateTables = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const count = Number(req.body.count);

  if (!count || count < 1 || count > 100) {
    res.status(400).json({ message: 'Please provide a valid table count (1–100)' });
    return;
  }

  const createdTables = [];

  for (let i = 1; i <= count; i++) {
    const tableNum = String(i);
    const exists = await Table.findOne({ restaurantId, tableNumber: tableNum });
    if (!exists) {
      const table = await Table.create({
        restaurantId,
        tableNumber: tableNum,
        activePin: String(Math.floor(1000 + Math.random() * 9000)),
      });
      createdTables.push(table);
    }
  }

  const allTables = await Table.find({ restaurantId }).sort({ tableNumber: 1 });
  res.status(201).json({
    message: `${createdTables.length} new tables created`,
    tables: allTables,
  });
};

// DELETE /api/tables/:id
export const deleteTable = async (req: Request, res: Response): Promise<void> => {
  const restaurantId = req.user?.restaurantId;
  if (!restaurantId) {
    res.status(403).json({ message: 'Restaurant ID missing in token' });
    return;
  }

  const table = await Table.findOne({ _id: req.params.id, restaurantId });

  if (!table) {
    res.status(404).json({ message: 'Table not found' });
    return;
  }

  if (table.status !== 'AVAILABLE') {
    res.status(400).json({ message: 'Cannot delete an occupied or billing table' });
    return;
  }

  await table.deleteOne();
  res.json({ message: 'Table deleted' });
};