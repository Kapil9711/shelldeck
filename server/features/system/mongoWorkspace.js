'use strict';

const express = require('express');
const { MongoClient } = require('mongodb');
const { cleanWorkspaceSnapshot } = require('./workspaceSnapshot');

const SNAPSHOT_ID = 'workspace-v1';

/** Creates the MongoDB workspace routes and manages one connection for the ShellDeck server. */
function createMongoWorkspace() {
  const router = express.Router();
  router.use(express.json({ limit: '5mb' }));
  let connection;
  let changingConnection = false;
  let stopped = false;

  router.get('/connection', async (_req, res) => {
    const current = connection;
    if (!current) return res.json({ connected: false });
    try {
      await current.db.command({ ping: 1 });
      res.json({ connected: connection === current, database: current.db.databaseName });
    } catch {
      res.json({ connected: false });
    }
  });

  router.post('/connection', async (req, res) => {
    const uri = typeof req.body?.uri === 'string' ? req.body.uri.trim() : '';
    if (!/^mongodb(?:\+srv)?:\/\//i.test(uri)) {
      return res.status(400).json({ error: 'Enter a MongoDB connection string.' });
    }
    if (changingConnection || stopped) return res.status(409).json({ error: 'Connection change in progress.' });
    changingConnection = true;
    let client;
    try {
      client = new MongoClient(uri, { socketTimeoutMS: 5000, serverSelectionTimeoutMS: 5000, maxPoolSize: 4 });
      const hasDatabase = /^mongodb(?:\+srv)?:\/\/[^/?]+\/[^?]+/i.test(uri);
      const target = hasDatabase ? client.db() : client.db('shelldeck');
      await target.command({ ping: 1 });
      if (stopped) return res.status(503).json({ error: 'ShellDeck is shutting down.' });
      const previous = connection;
      connection = { client, db: target };
      client = undefined;
      await previous?.client.close().catch(() => {});
      res.json({ connected: true, database: target.databaseName });
    } catch {
      res.status(400).json({ error: 'Could not connect to MongoDB. Check the connection string and database access.' });
    } finally {
      await client?.close().catch(() => {});
      changingConnection = false;
    }
  });

  router.get('/snapshot', async (_req, res) => {
    const current = connection;
    if (!current) return res.status(409).json({ error: 'Connect to MongoDB first.' });
    let document;
    try {
      document = await current.db.collection('shelldeck_state').findOne({ _id: SNAPSHOT_ID });
    } catch {
      return res.status(503).json({ error: 'Could not read MongoDB. Check the connection and read access.' });
    }
    if (!document) return res.status(404).json({ error: 'No ShellDeck state has been saved in this database.' });
    try {
      res.json({ snapshot: cleanWorkspaceSnapshot(document.snapshot), savedAt: document.savedAt });
    } catch {
      res.status(422).json({ error: 'The saved MongoDB state is invalid or unsupported.' });
    }
  });

  router.put('/snapshot', async (req, res) => {
    const current = connection;
    if (!current) return res.status(409).json({ error: 'Connect to MongoDB first.' });
    let snapshot;
    try {
      snapshot = cleanWorkspaceSnapshot(req.body?.snapshot);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    const savedAt = new Date().toISOString();
    try {
      await current.db.collection('shelldeck_state').replaceOne(
        { _id: SNAPSHOT_ID }, { _id: SNAPSHOT_ID, snapshot, savedAt }, { upsert: true, writeConcern: { w: 'majority' } },
      );
      res.json({ savedAt });
    } catch {
      res.status(503).json({ error: 'Could not save to MongoDB. Check the connection and write access.' });
    }
  });

  return {
    router,
    async close() {
      stopped = true;
      const current = connection;
      connection = undefined;
      await current?.client.close().catch(() => {});
    },
  };
}

module.exports = { createMongoWorkspace };
