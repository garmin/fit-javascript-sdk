/////////////////////////////////////////////////////////////////////////////////////////////
// Copyright 2026 Garmin International, Inc.
// Licensed under the Flexible and Interoperable Data Transfer (FIT) Protocol License; you
// may not use this file except in compliance with the Flexible and Interoperable Data
// Transfer (FIT) Protocol License.
/////////////////////////////////////////////////////////////////////////////////////////////

import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import * as fs from "fs";

import CRC from "../src/crc-calculator.js";
import Decoder from "../src/decoder.js";
import FIT from "../src/fit.js";
import Profile from "../src/profile.js";
import Stream from "../src/stream.js";
import Data from "./data/test-data.js";
import HrData from "./data/test-data-expand-hr-mesgs.js";
import { uint16LE, uint32LE, uint64LE, buildFit } from "./utils/fit-builder.js";
import { DEFAULT_CUSTOM_MESG_NUM, addCustomMesgToFitProfile, encodeThenDecodeMesgs } from "./testUtils.js";

describe("Decoder Tests", () => {
    describe("Decoder Constructor Tests", () => {
        test("Constructor should throw when no Stream is provided.", () => {
            expect(() => { new Decoder() }).toThrowError("FIT Runtime Error");
        });
    });

    describe("Decoder Is FIT Tests", () => {
        describe("isFIT()", () => {
            test("Is a FIT File", () => {
                const stream = Stream.fromByteArray(Data.fitFileShort);
                expect(Decoder.isFIT(stream)).toBe(true);
            });

            test("When stream length is zero isFIT() returns false", () => {
                const stream = Stream.fromByteArray([]);
                expect(Decoder.isFIT(stream)).toBe(false);
            });

            test("Input Length < 14", () => {
                const stream = Stream.fromByteArray([0xE]);
                expect(Decoder.isFIT(stream)).toBe(false);
            });

            test("Header Size != 14 || 12", () => {
                const stream = Stream.fromByteArray([0xFF, 0x10, 0xD9, 0x07, 0x00, 0x00, 0x00, 0x00, 0x2E, 0x46, 0x49, 0x54, 0x91, 0x33, 0x00, 0x00]);
                expect(Decoder.isFIT(stream)).toBe(false);
            });

            test("Data Type != .FIT", () => {
                const stream = Stream.fromByteArray([0x0E, 0x10, 0xD9, 0x07, 0x00, 0x00, 0x00, 0x00, 0xFF, 0xFF, 0xFF, 0xFF, 0x91, 0x33, 0x00, 0x00]);
                expect(Decoder.isFIT(stream)).toBe(false);
            });
        });
    });

    describe("Decoder Check Integrity Tests", () => {

        describe("checkIntegrity()", () => {
            test("When file is valid Check Integrity returns true", () => {
                const stream = Stream.fromByteArray(Data.fitFileChained);
                const decode = new Decoder(stream);
                expect(decode.checkIntegrity()).toBe(true);
            });

            test("When file is not a FIT checkIntegrity() returns false", () => {
                const isFITMock = vi
                    .spyOn(Decoder.prototype, "isFIT")
                    .mockImplementationOnce(() => {
                        return false;
                    });

                const stream = Stream.fromByteArray(Data.fitFileChained);
                const decode = new Decoder(stream);
                expect(decode.checkIntegrity()).toBe(false);
            });

            test("When stream length less than expected checkIntegrity() returns false", () => {
                const stream = Stream.fromByteArray([0x0E, 0x10, 0xD9, 0x07, 0xFF, 0x00, 0x00, 0x00, 0x2E, 0x46, 0x49, 0x54, 0x91, 0x33, 0x00, 0x00]);
                const decode = new Decoder(stream);
                expect(decode.checkIntegrity()).toBe(false);
            });

            test("When Header CRC is incorrect checkIntegrity() returns false", () => {
                const calculateCRCMock = vi
                    .spyOn(CRC, "calculateCRC")
                    .mockImplementationOnce(() => {
                        return false;
                    });

                const stream = Stream.fromByteArray(Data.fitFileChained);
                const decode = new Decoder(stream);
                expect(decode.checkIntegrity()).toBe(false);
            });

            test("When File CRC is incorrect checkIntegrity() returns false", () => {
                const stream = Stream.fromByteArray([0x0E, 0x20, 0x8B, 0x08, 0x0B, 0x00, 0x00, 0x00, 0x2E, 0x46, 0x49, 0x54, 0xCC, 0xFB, 0x40, 0x00, 0x00, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0x04, 0xFF, 0xFF,]);
                const decode = new Decoder(stream);
                expect(decode.checkIntegrity()).toBe(false);
            });
        });
    });

    describe("Decoder FIT File Tests", () => {
        test("When file is not a FIT read() returns an error", () => {
            const isFITMock = vi
                .spyOn(Decoder.prototype, "isFIT")
                .mockImplementationOnce(() => {
                    return false;
                });

            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBeGreaterThanOrEqual(1);

        });

        test("Decoding should not reset the stream", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);

            decode.read();
            expect(stream.position).toBe(stream.length);

            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages).toEqual({});
        });

        test("There should be 1 file_id messsage", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            expect(decode.checkIntegrity()).toBe(true);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
        });

        test("File with invalid CRC should fail", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortInvalidCRC);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(1);
            expect(messages["fileIdMesgs"].length).toBe(1);
        });
    });

    describe("Chained FIT File Tests", () => {
        test("There should be 2 file_id messsages", () => {
            const stream = Stream.fromByteArray(Data.fitFileChained);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(2);
        });

        test("There should be 1 file_id messsage", () => {
            const stream = Stream.fromByteArray(Data.fitFileChainedWeirdVivoki);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
        });
    });

    describe("Profile Version Tests", () => {
        test("Profile version should be parsed and returned", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { profileVersion, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(profileVersion).toEqual({
                major: 21,
                minor: 173
            });
        });
    });

    describe("Skip Header Flag Tests", () => {
        test("File with invalid header should not fail when skipHeader: true", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortInvalidHeader);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ skipHeader: true});

            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
        });

        test("File with invalid header should fail when skipHeader: false", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortInvalidHeader);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ skipHeader: false});

            expect(errors.length).toBe(1);
        });

        test("File with valid header should not fail when skipHeader: true", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ skipHeader: true});

            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
        });

        test("File with invalid CRC should not fail when skipHeader: true", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortInvalidCRC);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ skipHeader: true});

            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
        })
    });

    describe("Data Only Flag Tests", () => {
        test("File with no header should not fail when dataOnly: true", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortDataOnly);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ dataOnly: true});

            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
        });

        test("File with no header should faile when dataOnly: false", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortDataOnly);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ dataOnly: false});

            expect(errors.length).toBe(1);
        });

        test("File with valid header should not fail when dataOnly: true", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ dataOnly: true});

            expect(errors.length).toBe(1);
        });

        test("File with invalid CRC should not fail when dataOnly: true", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortInvalidCRC.slice(14));
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ dataOnly: true});

            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
        });
    });

    describe("Convert Date Options Tests", () => {
        test("Date Time should be Date by default", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
            expect(messages["fileIdMesgs"][0].timeCreated.toString()).toBe(new Date(1000000000000 + 631065600000).toString());
        });

        test("Date Time should be Date when convertDateTimesToDates: true", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ convertDateTimesToDates: true });
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
            expect(messages["fileIdMesgs"][0].timeCreated.toString()).toBe(new Date(1000000000000 + 631065600000).toString());
        });

        test("Date Time should be integer when convertDateTimesToDates: false", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ convertDateTimesToDates: false });
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
            expect(messages["fileIdMesgs"][0].timeCreated).toBe(1000000000);
        });
    });

    describe("Convert Type Options Tests", () => {
        test("Types should be converted by default", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
            expect(messages["fileIdMesgs"][0].type).toBe("activity");
        });

        test("Types should be converted when convertTypesToStrings: true", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ convertTypesToStrings: true });
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
            expect(messages["fileIdMesgs"][0].type).toBe("activity");
        });

        test("Types should be integers when convertTypesToStrings: false", () => {
            const stream = Stream.fromByteArray(Data.fitFileShort);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ convertTypesToStrings: false });
            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
            expect(messages["fileIdMesgs"][0].type).toBe(4);
        });
    });

    describe("Apply Scale and Offset Options Tests", () => {
        test("Apply Scale and Offset should be applied by default", () => {
            const buf = fs.readFileSync("test/data/Activity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages["recordMesgs"][0].altitude).toBe(127);
        });

        test("Apply Scale and Offset should be applied when applyScaleAndOffset :true", () => {
            const buf = fs.readFileSync("test/data/Activity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ applyScaleAndOffset: true });
            expect(errors.length).toBe(0);
            expect(messages["recordMesgs"][0].altitude).toBe(127);
        });

        test("Apply Scale and Offset should not be applied when applyScaleAndOffset: false", () => {
            const buf = fs.readFileSync("test/data/Activity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ applyScaleAndOffset: false, mergeHeartRates: false });
            expect(errors.length).toBe(0);
            expect(messages["recordMesgs"][0].altitude).toBe(3135);
        });

        test("Scale and Offset should be applied to arrays", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            const leftPowerPhase = messages.recordMesgs[28].leftPowerPhase;
            const leftPowerPhasePeak = messages.recordMesgs[28].leftPowerPhasePeak;

            const rightPowerPhase = messages.recordMesgs[28].rightPowerPhase;
            const rightPowerPhasePeak = messages.recordMesgs[28].rightPowerPhasePeak;

            expect(leftPowerPhase).toEqual([337.5000052734376, 199.68750312011724]);
            expect(leftPowerPhasePeak).toEqual([75.93750118652346, 104.0625016259766]);

            expect(rightPowerPhase).toEqual([7.031250109863283, 205.31250320800785]);
            expect(rightPowerPhasePeak).toEqual([70.31250109863284, 106.8750016699219]);
        });
    });

    describe("Compressed Timestamp Data Message Tests", () => {
        test("Compressed Timestamp Data Message should error", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortCompressedTimestamp);
            const decode = new Decoder(stream);
            const { errors } = decode.read();
            expect(errors.length).toBe(1);
            expect(errors[0].message).toContain("unexpected compressed timestamp header found");
        });
    });

    describe("Decoder FIT Files With Developer Data Tests", () => {
        test("When Developer Data exists, it should be read", () => {
            const buf = fs.readFileSync("test/data/Activity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages.recordMesgs.length).toBe(3601);

            expect(messages.fieldDescriptionMesgs[0].fieldName).toBe("Doughnuts Earned");
            expect(messages.developerDataIdMesgs[0].applicationId.join('')).toBe("3210547689101112131415");
            expect(messages.sessionMesgs[0].developerFields[0]).toBeCloseTo(3, 0);

            messages.recordMesgs.forEach((recordMesg) => {
                expect(recordMesg.heartRate).toBe(recordMesg.developerFields[1]);
            });
        });

        test("When Developer Data exists but there is no field description message, the decoder should not break", () => {
            const stream = Stream.fromByteArray(Data.fitFileDevDataWithoutFieldDescription);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages.activityMesgs.length).toBe(1);
        });

        test("When Developer Data is a multibyte base type, it should be decoded correctly", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortMultibyteDevData);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages.sessionMesgs.length).toBe(1);

            expect(messages.sessionMesgs[0].developerFields[0]).toBe(1234);
        });

        describe("Malformed developer field definitions", () => {
            const mesgDefinition = (localNum, globalMesgNum, fieldDefs, devFieldDefs = []) => {
                const data = [0x40 | localNum | (devFieldDefs.length > 0 ? 0x20 : 0x00), 0x00, 0x00, ...uint16LE(globalMesgNum), fieldDefs.length];
                fieldDefs.forEach((fieldDef) => data.push(...fieldDef));
                if (devFieldDefs.length > 0) {
                    data.push(devFieldDefs.length);
                    devFieldDefs.forEach((devFieldDef) => data.push(...devFieldDef));
                }
                return data;
            };

            const addFileHeaderAndCrc = (dataSection) => {
                const header = [0x0E, 0x20, 0xE8, 0x03, ...uint32LE(dataSection.length), 0x2E, 0x46, 0x49, 0x54];
                header.push(...uint16LE(CRC.calculateCRC(header, 0, 12)));

                const fileData = [...header, ...dataSection];
                return [...fileData, ...uint16LE(CRC.calculateCRC(fileData, 0, fileData.length))];
            };

            // Builds a developer field description followed by two session messages that use it.
            const buildDevDataFit = (fitBaseTypeId, devFieldSize, devFieldBytes) => {
                const uint8 = FIT.BaseType.UINT8;
                const data = [
                    ...mesgDefinition(0, Profile.MesgNum.DEVELOPER_DATA_ID, [[3, 1, uint8]]),
                    0x00, 0x00,
                    ...mesgDefinition(1, Profile.MesgNum.FIELD_DESCRIPTION, [[0, 1, uint8], [1, 1, uint8], [2, 1, uint8]]),
                    0x01, 0x00, 0x01, fitBaseTypeId,
                    ...mesgDefinition(2, Profile.MesgNum.SESSION, [[253, 4, FIT.BaseType.UINT32Z | 0x80]], [[1, devFieldSize, 0]]),
                ];
                [1000, 2000].forEach((timestamp) => data.push(0x02, ...uint32LE(timestamp), ...devFieldBytes));
                return addFileHeaderAndCrc(data);
            };

            test.each([
                ["size is not a multiple of the base type size", FIT.BaseType.UINT16, 3, [0x01, 0x02, 0x03]],
                ["size is not a multiple of a 4 byte base type size", FIT.BaseType.UINT32, 6, [0x01, 0x02, 0x03, 0x04, 0x05, 0x06]],
                ["size is zero", FIT.BaseType.UINT16, 0, []],
            ])("When a developer field %s, the field should be skipped", (_, fitBaseTypeId, size, bytes) => {
                const stream = Stream.fromByteArray(buildDevDataFit(fitBaseTypeId, size, bytes));
                const { messages, errors } = new Decoder(stream).read();

                expect(errors.length).toBe(0);
                expect(messages.sessionMesgs.length).toBe(2);
                messages.sessionMesgs.forEach((sessionMesg) => expect(sessionMesg.developerFields).toBeUndefined());
            });

            test("When a field description has an unsupported base type, the developer field should be skipped", () => {
                const stream = Stream.fromByteArray(buildDevDataFit(0x1F, 2, [0x01, 0x02]));
                const { messages, errors } = new Decoder(stream).read();

                expect(errors.length).toBe(0);
                expect(messages.sessionMesgs.length).toBe(2);
                messages.sessionMesgs.forEach((sessionMesg) => expect(sessionMesg.developerFields).toBeUndefined());
            });
        });
    });

    describe("Component Expansion Tests", () => {
        test("Component Expansion should be used by default", () => {
            const buf = fs.readFileSync("test/data/Activity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            messages["recordMesgs"].forEach((recordMesg) => {
                expect(recordMesg.enhancedAltitude).toBe(recordMesg.altitude);
                expect(recordMesg.enhancedSpeed).toBe(recordMesg.speed);
            });
            // TODO - Check "enhanced" values in Session and Lap messages (need to use a different file.)
        });

        test("Component Expansion should be used when expandComponents:true", () => {
            const buf = fs.readFileSync("test/data/Activity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ expandComponents: true });
            expect(errors.length).toBe(0);

            messages["recordMesgs"].forEach((recordMesg) => {
                expect(recordMesg.enhancedAltitude).toBe(recordMesg.altitude);
                expect(recordMesg.enhancedSpeed).toBe(recordMesg.speed);
            });
            // TODO - Check "enhanced" values in Session and Lap messages (need to use a different file.)
        });

        test("Component Expansion should not be used when expandComponents:false", () => {
            const buf = fs.readFileSync("test/data/Activity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ expandComponents: false, mergeHeartRates: false });
            expect(errors.length).toBe(0);

            messages["recordMesgs"].forEach((recordMesg) => {
                expect(recordMesg.enhancedAltitude).not.toBeDefined();
                expect(recordMesg.enhancedSpeed).not.toBeDefined();
            });
            // TODO - Check "enhanced" values in Session and Lap messages (need to use a different file.)
        });

        test("HR message event_timestamp12 field should expand into event_timestamp as array", () => {
            const buf = fs.readFileSync("test/data/HrmPluginTestActivity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            let i = 0;
            messages.hrMesgs.forEach(hrMesg => {
                const eventTimestamps = Array.isArray(hrMesg.eventTimestamp) ? hrMesg.eventTimestamp : [hrMesg.eventTimestamp];
                eventTimestamps.forEach(eventTimestamp => {
                    expect(eventTimestamp).toBeCloseTo(HrData.componentExpansionOfHrMessages[i++], 10);
                });
            })
        });

        test("Component Expansion should work with expanded components which are enums", () => {
            const stream = Stream.fromByteArray(Data.fitFileMonitoring);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();

            expect(errors.length).toBe(0);
            expect(messages.monitoringMesgs.length).toBe(4);

            expect(messages.monitoringMesgs[0].activityType).toBe("running");
            expect(messages.monitoringMesgs[0].intensity).toBe(3);
            expect(messages.monitoringMesgs[0].cycles).toBe(10);

            expect(messages.monitoringMesgs[1].activityType).toBe("walking");
            expect(messages.monitoringMesgs[1].intensity).toBe(0);
            expect(messages.monitoringMesgs[1].cycles).toBe(30);

            expect(messages.monitoringMesgs[2].activityType).toBe(30);
            expect(messages.monitoringMesgs[2].intensity).toBe(0);
            expect(messages.monitoringMesgs[2].cycles).toBe(15);

            expect(messages.monitoringMesgs[3].activityType).toBe(undefined);
            expect(messages.monitoringMesgs[3].intensity).toBe(undefined);
            expect(messages.monitoringMesgs[3].cycles).toBe(15);
        });

        test("Component Expansion should expand components which have their own components", () => {
            const stream = Stream.fromByteArray(Data.fitFileCompressedSpeedAndDistance);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            expect(messages.recordMesgs[0].distance).toBe(8)
            expect(messages.recordMesgs[0].speed).toBe(1.39)

            // Speed should also expand into enhanced speed
            expect(messages.recordMesgs[0].enhancedSpeed).toBe(1.39)

            expect(messages.recordMesgs[1].distance).toBe(20)
            expect(messages.recordMesgs[1].speed).toBe(2.49)
            expect(messages.recordMesgs[1].enhancedSpeed).toBe(2.49)
        });

        test("Component Expansion into existing field should not create an array", () => {
            const stream = Stream.fromByteArray(Data.fitFileComponentFieldWithTarget);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);
            expect(messages.recordMesgs[0].altitude).toBe(messages.recordMesgs[0].enhancedAltitude);
        });

    });

    describe("Sub-Field Expansion Tests", () => {
        test("Sub Fields should be expanded by default", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            const gearChangeEventMesgs = messages.eventMesgs.filter((eventMesg) => eventMesg.hasOwnProperty('gearChangeData'));
            expect(gearChangeEventMesgs.length).toBe(Data.gearChangeData.length);

        });

        test("Sub Fields should be expanded when expandSubFields: true", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ expandSubFields: true });
            expect(errors.length).toBe(0);

            const gearChangeEventMesgs = messages.eventMesgs.filter((eventMesg) => eventMesg.hasOwnProperty('gearChangeData'));
            expect(gearChangeEventMesgs.length).toBe(Data.gearChangeData.length);
        });

        test("Sub Fields should not be expanded when expandSubFields: false", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ expandSubFields: false });
            expect(errors.length).toBe(0);

            const gearChangeEventMesgs = messages.eventMesgs.filter((eventMesg) => eventMesg.hasOwnProperty('gearChangeData'));
            expect(gearChangeEventMesgs.length).toBe(0);
        });

        test("Sub Fields should have types converted to strings", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            const riderPositionEventMesgs = messages.eventMesgs.filter((eventMesg) => eventMesg.hasOwnProperty('riderPosition'));

            const someAreIntegers = riderPositionEventMesgs.some(mesg => Number.isInteger(mesg.riderPosition));

            expect(someAreIntegers).toBeFalsy();

        });

        const workout800mRepeats = [
            { data: Data.workout800mRepeatsLittleEndian },
            { data: Data.workout800mRepeatsBigEndian }];

        test.each(workout800mRepeats)("Sub Fields should have scale and offset applied", ({ data: workout800mRepeat }) => {
            const stream = Stream.fromByteArray(workout800mRepeat);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            const durationDistanceWktSteps = messages.workoutStepMesgs.filter((workoutStepMesg) => workoutStepMesg.hasOwnProperty('durationDistance'));

            const distances = [4000, 800, 200, 1000];

            durationDistanceWktSteps.forEach((workoutStepMesg, index) => {
                expect(workoutStepMesg.durationDistance).toBe(distances[index]);
            });
        });
    });

    describe("Accumulated Field Tests", () => {
        test("Expanded Components which accumulate should accumulate", () => {
            const stream = Stream.fromByteArray(Data.fitFileAccumulatedComponents);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            expect(messages.recordMesgs[0].cycles).toBe(254)
            expect(messages.recordMesgs[0].totalCycles).toBe(254)

            expect(messages.recordMesgs[1].cycles).toBe(0)
            expect(messages.recordMesgs[1].totalCycles).toBe(256)

            expect(messages.recordMesgs[2].cycles).toBe(1)
            expect(messages.recordMesgs[2].totalCycles).toBe(257)
        });

        test("Expanded Components which accumulate and have an initial non-expanded value should accumulate", () => {
            const stream = Stream.fromByteArray(Data.fitFileCompressedSpeedAndDistanceWithInitialDistance);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            // The first distance field is not expanded from a compressedSpeedDistance field
            expect(messages.recordMesgs[0].distance).toBe(2)
            expect(messages.recordMesgs[1].distance).toBe(264)
            expect(messages.recordMesgs[2].distance).toBe(276)
        });

        test.for([
            { description: "component field decoded before accumulated field", mesg: { cycles: 9, totalCycles: 19 } },
            { description: "accumulated field decoded before component field", mesg: { totalCycles: 19, cycles: 9 } },
        ])("Decoding an accumulated field alongside its component field does not throw when $description", ({ mesg }) => {
            const { messages, errors } = encodeThenDecodeMesgs([{ mesgNum: Profile.MesgNum.RECORD, mesg }],);

            expect(errors.length).toBe(0);
            expect(messages.recordMesgs.length).toBe(1);
            expect(messages.recordMesgs[0].cycles).toBe(9);
            expect(messages.recordMesgs[0].totalCycles).toBe(19);
        });
    });

    describe("Sub Field and Component Expansion Tests", () => {
        test("Sub Field Plus Component Expansion should create gear change data fields", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            const gearChangeEventMesgs = messages.eventMesgs.filter((eventMesg) => eventMesg.hasOwnProperty('gearChangeData'));

            expect(gearChangeEventMesgs.length).toBe(Data.gearChangeData.length);

            gearChangeEventMesgs.forEach((mesg, index) => {
                const expected = Data.gearChangeData[index];
                expect(mesg.frontGearNum).toBe(expected.frontGearNum);
                expect(mesg.frontGear).toBe(expected.frontGear);
                expect(mesg.rearGearNum).toBe(expected.rearGearNum);
                expect(mesg.rearGear).toBe(expected.rearGear);
                expect(mesg.data).toBe(expected.data);
                expect(mesg.gearChangeData).toBe(expected.gearChangeData);
            });
        });
    });

    describe("Mesg Listener Tests", () => {
        test("Mesg Listener Should Be Called", () => {
            const buf = fs.readFileSync("test/data/Activity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);

            const { errors } = decode.read({
                mesgListener: (mesgNum, mesg) => {
                    throw Error("Message Listener was Called!!!")
                }
            });

            expect(errors.length).toBe(1);
            expect(errors[0].message).toBe("Message Listener was Called!!!");
        });
    });

    describe("Merge Heart Rates Tests", () => {
        test("Merge Heart Rates should be applied by default test", () => {
            const buf = fs.readFileSync("test/data/HrmPluginTestActivity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();
            expect(errors.length).toBe(0);

            expect(messages.recordMesgs.every(recordMesg => recordMesg.hasOwnProperty("heartRate"))).toBe(true);
        });

        test("Merge Heart Rates should be applied when mergeHeartRates: true", () => {
            const buf = fs.readFileSync("test/data/HrmPluginTestActivity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ mergeHeartRates: true });
            expect(errors.length).toBe(0);

            expect(messages.recordMesgs.every(recordMesg => recordMesg.hasOwnProperty("heartRate"))).toBe(true);
        });

        test("Merge Heart Rates should not be applied when mergeHeartRates: false", () => {
            const buf = fs.readFileSync("test/data/HrmPluginTestActivity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ mergeHeartRates: false });
            expect(errors.length).toBe(0);

            expect(messages.recordMesgs.every(recordMesg => recordMesg.hasOwnProperty("heartRate"))).toBe(false);
        });

        test("When applyScaleAndOffset: false && mergeHeartRates: true there should be an error", () => {
            const buf = fs.readFileSync("test/data/HrmPluginTestActivity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ applyScaleAndOffset: false });
            expect(errors.length).toBe(1);
        });

        test("When expandComponents: false && mergeHeartRates: true there should be an error", () => {
            const buf = fs.readFileSync("test/data/HrmPluginTestActivity.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ expandComponents: false });
            expect(errors.length).toBe(1);
        });
    });

    describe("Corrupt File Tests", () => {
        test("When the field definition size and data type do not match, read past the field", () => {
            const stream = Stream.fromByteArray(Data.fitFileShortWithWrongFieldDefSize);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read();

            expect(errors.length).toBe(0);
            expect(messages["fileIdMesgs"].length).toBe(1);
            expect(messages.fileIdMesgs[0].hasOwnProperty("timeCreated")).toBe(false);

        });
    });

    describe("Decode Include Unknown Data", () => {
        test("When decoding a file with the includeUnknownData flag set to true", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { errors } = decode.read({ includeUnknownData: true });

            expect(errors.length).toBe(0);
        });

        test("When decoding a file with the includeUnknownData flag set to false", () => {
            const buf = fs.readFileSync("test/data/WithGearChangeData.fit");
            const stream = Stream.fromBuffer(buf);
            const decode = new Decoder(stream);
            const { errors } = decode.read({ includeUnknownData: false });

            expect(errors.length).toBe(0);
        });

        test("When decoding a file with an unknown field before an accumulated field with the includeUnknownData flag set to true", () => {
            const stream = Stream.fromByteArray(Data.unknownFieldBeforeAccumulatedField);
            const decode = new Decoder(stream);
            const { messages, errors } = decode.read({ includeUnknownData: true });

            expect(errors.length).toBe(0);
        });
    });

    describe("Decode Legacy Array Mode", () => {
        test.each([
            { description: "legacyArrayMode: true allows arrays for non-array fields", options: { legacyArrayMode: true }, isArray: true, expected: ["activity", "sport"] },
            { description: "legacyArrayMode: false enforces profile arrays", options: { legacyArrayMode: false }, isArray: false, expected: "activity" },
            { description: "legacyArrayMode defaults to false", options: undefined, isArray: false, expected: "activity" },
        ])("$description", ({ options, isArray, expected }) => {
            const stream = Stream.fromByteArray(Data.fitFileUndefinedFieldArray);
            const decoder = new Decoder(stream);
            const { messages, errors } = decoder.read(options);

            expect(errors.length).toBe(0);
            expect(Array.isArray(messages.fileIdMesgs[0].type)).toBe(isArray);
            if (isArray) {
                expect(messages.fileIdMesgs[0].type).toEqual(expected);
            } else {
                expect(messages.fileIdMesgs[0].type).toBe(expected);
            }
        });
    });

    describe("Invalid Value Tests", () => {
        const invalidValueCases = [
            { label: "Enum", recordMesg: { activityType: FIT.BaseTypeDefinitions[FIT.BaseType.ENUM].invalid } },
            { label: "SInt8", recordMesg: { left_pco: FIT.BaseTypeDefinitions[FIT.BaseType.SINT8].invalid } },
            { label: "UInt8", recordMesg: { cadence: FIT.BaseTypeDefinitions[FIT.BaseType.UINT8].invalid } },
            { label: "SInt16", recordMesg: { grade: FIT.BaseTypeDefinitions[FIT.BaseType.SINT16].invalid / 100 } },
            { label: "UInt16", recordMesg: { power: FIT.BaseTypeDefinitions[FIT.BaseType.UINT16].invalid } },
            { label: "SInt32", recordMesg: { positionLat: FIT.BaseTypeDefinitions[FIT.BaseType.SINT32].invalid } },
            { label: "UInt32", recordMesg: { timestamp: FIT.BaseTypeDefinitions[FIT.BaseType.UINT32].invalid } },
        ];

        test.each(invalidValueCases)("$label: Fields that have invalid values are dropped", ({ label, recordMesg }) => {
            const { messages, errors } = encodeThenDecodeMesgs([
                { mesgNum: Profile.MesgNum.RECORD, mesg: { ...recordMesg, heartRate: 50 } },
            ]);

            // The invalid fields should not be present
            expect(messages.recordMesgs).toStrictEqual([{ heartRate: 50 }]);
        });

        test("Fields with components that have invalid values are dropped", () => {
            const { messages, errors } = encodeThenDecodeMesgs([
                { mesgNum: Profile.MesgNum.RECORD, mesg: { speed: 65.535, heartRate: 60 } },
            ]);

            expect(errors.length).toBe(0);

            // The invalid speed field and its component should not be present
            expect(messages.recordMesgs).toStrictEqual([{ heartRate: 60 }]);
        });
    });
});

const RECORD = Profile.MesgNum.RECORD;
const MONITORING = Profile.MesgNum.MONITORING;
const UINT8 = FIT.BaseType.UINT8;
const UINT16 = FIT.BaseType.UINT16;
const UINT32 = FIT.BaseType.UINT32;
const UINT64 = FIT.BaseType.UINT64;
const BYTE = FIT.BaseType.BYTE;

const ALTITUDE_FIELD_NUM  = Profile.messages[Profile.MesgNum.RECORD].fields[2].num;
const SPEED_FIELD_NUM = Profile.messages[Profile.MesgNum.RECORD].fields[6].num;
const CYCLES_RECORD_FIELD_NUM = Profile.messages[Profile.MesgNum.RECORD].fields[18].num;
const COMPRESSED_SPEED_DISTANCE_FIELD_NUM = Profile.messages[Profile.MesgNum.RECORD].fields[8].num;
const CURRENT_ACTIVITY_TYPE_INTENSITY_FIELD_NUM = Profile.messages[Profile.MesgNum.MONITORING].fields[24].num;
const CYCLES_MONITORING_FIELD_NUM = Profile.messages[Profile.MesgNum.MONITORING].fields[3].num;

describe("Component Expansion By Base Type Tests", () => {
    const parameters = [
        {
            label: "UINT16 speed -> UINT32 enhanced_speed, scale only",
            mesgNum: RECORD, fieldDefs: [[SPEED_FIELD_NUM, 2, UINT16]], recordData: uint16LE(1390),
            mesgKey: "recordMesgs", expected: { speed: 1.39, enhancedSpeed: 1.39 },
        },
        {
            label: "UINT16 speed -> UINT32 enhanced_speed, integer result",
            mesgNum: RECORD, fieldDefs: [[SPEED_FIELD_NUM, 2, UINT16]], recordData: uint16LE(5000),
            mesgKey: "recordMesgs", expected: { speed: 5.0, enhancedSpeed: 5 },
        },
        {
            label: "UINT16 altitude -> UINT32 enhanced_altitude, positive",
            mesgNum: RECORD, fieldDefs: [[ALTITUDE_FIELD_NUM, 2, UINT16]], recordData: uint16LE(3000),
            mesgKey: "recordMesgs", expected: { altitude: 100.0, enhancedAltitude: 100 },
        },
        {
            label: "UINT16 altitude -> UINT32 enhanced_altitude, zero",
            mesgNum: RECORD, fieldDefs: [[ALTITUDE_FIELD_NUM, 2, UINT16]], recordData: uint16LE(2500),
            mesgKey: "recordMesgs", expected: { altitude: 0.0, enhancedAltitude: 0 },
        },
        {
            label: "UINT16 altitude -> UINT32 enhanced_altitude, negative",
            mesgNum: RECORD, fieldDefs: [[ALTITUDE_FIELD_NUM, 2, UINT16]], recordData: uint16LE(2000),
            mesgKey: "recordMesgs", expected: { altitude: -100.0, enhancedAltitude: -100 },
        },
        {
            label: "UINT8 cycles -> UINT32 total_cycles, accumulated",
            mesgNum: RECORD, fieldDefs: [[CYCLES_RECORD_FIELD_NUM, 1, UINT8]], recordData: [100],
            mesgKey: "recordMesgs", expected: { cycles: 100, totalCycles: 100 },
        },
        {
            label: "UINT8 cycles -> UINT32 total_cycles, max non-invalid",
            mesgNum: RECORD, fieldDefs: [[CYCLES_RECORD_FIELD_NUM, 1, UINT8]], recordData: [254],
            mesgKey: "recordMesgs", expected: { cycles: 254, totalCycles: 254 },
        },
        {
            label: "BYTE[3] compressed_speed_distance -> multi-component cascade",
            mesgNum: RECORD, fieldDefs: [[COMPRESSED_SPEED_DISTANCE_FIELD_NUM, 3, BYTE]], recordData: [0x8B, 0x00, 0x08],
            mesgKey: "recordMesgs", expected: { speed: 1.39, distance: 8, enhancedSpeed: 1.39 },
        },
        {
            label: "BYTE -> enum activity_type + UINT8 intensity, multi-component",
            mesgNum: MONITORING, fieldDefs: [[CURRENT_ACTIVITY_TYPE_INTENSITY_FIELD_NUM, 1, BYTE], [CYCLES_MONITORING_FIELD_NUM, 4, UINT32]],
            recordData: [0x61, ...uint32LE(20)],
            mesgKey: "monitoringMesgs", expected: { activityType: "running", intensity: 3, cycles: 10.0 },
        },
        {
            label: "BYTE -> enum activity_type=walking, intensity=0",
            mesgNum: MONITORING, fieldDefs: [[CURRENT_ACTIVITY_TYPE_INTENSITY_FIELD_NUM, 1, BYTE], [CYCLES_MONITORING_FIELD_NUM, 4, UINT32]],
            recordData: [0x06, ...uint32LE(30)],
            mesgKey: "monitoringMesgs", expected: { activityType: "walking", intensity: 0, cycles: 15.0 },
        },
    ];

    test.each(parameters)("$label", (scenario) => {
        const data = buildFit(scenario.mesgNum, scenario.fieldDefs, [scenario.recordData]);
        const stream = Stream.fromByteArray(data);
        const decoder = new Decoder(stream);
        const { messages, errors } = decoder.read({ mergeHeartRates: false });
        expect(errors.length).toBe(0);
        const msg = messages[scenario.mesgKey][0];
        for (const [key, val] of Object.entries(scenario.expected)) {
            if (typeof val === "number" && !Number.isInteger(val)) {
                expect(msg[key]).toBeCloseTo(val);
            } else {
                expect(msg[key]).toBe(val);
            }
        }
    });
});
