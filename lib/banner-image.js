'use strict';

const sharp = require('sharp');
const {isRaster} = require('../public/bureau-banners');

// Private profile banners keep the existing data URL storage format. Check the
// actual format before decoding any pixels and cap decoded work per request.
module.exports = async function validBannerImage(value) {
    if (value === '') return true;
    if (!isRaster(value)) return false;
    const [header, encoded] = value.split(',');
    const bytes = Buffer.from(encoded,'base64');
    if (bytes.toString('base64') !== encoded) return false;
    const format = header.slice(11,-7).toLowerCase();
    if (!(format === 'png' && bytes.subarray(0,8).toString('hex') === '89504e470d0a1a0a' ||
          format === 'jpeg' && bytes.subarray(0,3).toString('hex') === 'ffd8ff' ||
          format === 'webp' && bytes.toString('ascii',0,4) === 'RIFF' && bytes.toString('ascii',8,12) === 'WEBP')) return false;
    try {
        const image = sharp(bytes, {limitInputPixels: 4194304, failOn:'error'});
        const meta = await image.metadata();
        if (meta.format !== format || meta.pages > 1) return false;
        await image.resize(1,1).raw().toBuffer();
        return true;
    } catch {
        return false;
    }
};
