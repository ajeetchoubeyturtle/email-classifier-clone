const express = require('express');
const multer = require('multer');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { getDB } = require('../database/connection');
const { success, created, error } = require('../utils/envelope');
const logger = require('../config/logger');

const router = express.Router();

// Configure multer storage
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, process.env.UPLOAD_PATH || './uploads');
  },
  filename: (req, file, cb) => {
    const uuid = uuidv4();
    const ext = path.extname(file.originalname);
    cb(null, `${uuid}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: parseInt(process.env.UPLOAD_MAX_SIZE || '10485760'),
  },
  fileFilter: (req, file, cb) => {
    // Allow common file types
    const allowedMimes = [
      'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml',
      'application/pdf', 'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-excel',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'text/plain', 'text/csv',
      'application/zip', 'application/x-gzip',
      'video/mp4', 'audio/mpeg', 'audio/wav',
    ];
    if (allowedMimes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error(`File type ${file.mimetype} not allowed`), false);
    }
  },
});

// POST /api/v1/media — Upload file
router.post('/', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return error(res, 'No file uploaded', 400);

    const db = getDB();
    const fileUuid = path.parse(req.file.filename).name;

    const [media] = await db('media').insert({
      uuid: fileUuid,
      filename: req.file.originalname,
      content_type: req.file.mimetype,
      size: req.file.size,
      provider: 'filesystem',
      storage_key: req.file.filename,
      uploaded_by: req.session.userId,
    }).returning('*');

    return created(res, {
      uuid: media.uuid,
      filename: media.filename,
      content_type: media.content_type,
      size: media.size,
      url: `/uploads/${media.storage_key}`,
    });
  } catch (err) {
    logger.error('Upload error:', err);
    return error(res, 'Upload failed', 500);
  }
});

module.exports = router;
