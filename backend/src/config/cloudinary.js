const cloudinary = require('cloudinary').v2;
const logger = require('../utils/logger');

// Configure Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

/**
 * Upload file to Cloudinary
 * @param {Buffer|string} file - File buffer or path
 * @param {Object} options - Upload options
 * @returns {Promise<Object>} - Cloudinary response with url and public_id
 */
async function uploadToCloudinary(file, options = {}) {
  try {
    const uploadOptions = {
      resource_type: 'auto',
      folder: options.folder || 'campusiq',
      public_id: options.public_id,
      overwrite: options.overwrite !== false,
      ...options,
    };

    const result = await cloudinary.uploader.upload(file, uploadOptions);
    
    logger.info('File uploaded to Cloudinary:', { 
      public_id: result.public_id,
    });

    return {
      url: result.secure_url,
      publicId: result.public_id,
      format: result.format,
      resourceType: result.resource_type,
      bytes: result.bytes,
    };
  } catch (error) {
    logger.error('Cloudinary upload failed:', { error: error.message });
    throw new Error(`Failed to upload file: ${error.message}`);
  }
}

/**
 * Delete file from Cloudinary
 * @param {string} publicId - Cloudinary public_id
 * @param {string} resourceType - Resource type (image, video, raw)
 * @returns {Promise<Object>} - Deletion result
 */
async function deleteFromCloudinary(publicId, resourceType = 'image') {
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
    });
    
    logger.info('File deleted from Cloudinary:', { public_id: publicId });
    return result;
  } catch (error) {
    logger.error('Cloudinary deletion failed:', { error: error.message });
    throw new Error(`Failed to delete file: ${error.message}`);
  }
}

/**
 * Get Cloudinary file info
 * @param {string} publicId - Cloudinary public_id
 * @returns {Promise<Object>} - File info
 */
async function getCloudinaryResource(publicId) {
  try {
    const result = await cloudinary.api.resource(publicId);
    return result;
  } catch (error) {
    logger.error('Failed to get Cloudinary resource:', { error: error.message });
    throw new Error(`Failed to get file info: ${error.message}`);
  }
}

module.exports = {
  cloudinary,
  uploadToCloudinary,
  deleteFromCloudinary,
  getCloudinaryResource,
};
