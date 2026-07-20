import React, { useState, useContext, useCallback } from "react";
import {
  ScrollView,
  Text,
  View,
  Button,
  ToastAndroid,
  TouchableOpacity,
  StyleSheet,
} from "react-native";
import * as FileSystem from "expo-file-system";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";

import {
  CatchDataIcon,
  CatchDataItem,
  CatchDataText,
  CatchPhoto,
  CatchPhotoContainer,
  NavButton,
  NavButtonContainer,
} from "../../../components/catch-data/CatchData.styles";

import { FirebaseAuthenticationContext } from "../../../services/authentication/FirebaseAuthentication.context";
import { QRAuthenticationContext } from "../../../services/authentication/QRAuthentication.context";

import {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  CATCH_BUCKET,
} from "../../../config/supabase.config";

import formatDate from "../../../utils/formatDate";

function CatchDataUpload() {
  const { user } = useContext(QRAuthenticationContext);
  const { firebaseUser } = useContext(FirebaseAuthenticationContext);

  const [catchData, setCatchData] = useState(null);
  const [currentCatchIdx, setCurrentCatchIdx] = useState(0);

  //* Fetch catch data from the catchData.json file
  //! Currently, this re-fetches the fisherman profile data
  //! every time this screen is focused
  useFocusEffect(
    useCallback(() => {
      getCatchData();
    }, []),
  );

  async function getCatchData() {
    try {
      //  Get TrACE.AI folder URI
      const fileDir = FileSystem.documentDirectory;
      const catchDataURI = `${fileDir}catchData.json`;

      //  Read the catch data from catchData.json, if any
      const catchDataPromise = await FileSystem.getInfoAsync(catchDataURI);
      let catchDataContents = [];
      if (catchDataPromise.exists) {
        const unparsedData = await FileSystem.readAsStringAsync(catchDataURI);
        catchDataContents = JSON.parse(unparsedData);
      }

      //  Set the catch data to be displayed later
      //  Set an empty array if catchData.json doesn't exist
      setCatchData(catchDataContents);
    } catch (error) {
      //TODO: Handle error on async call
    }
  }

  //* onPress handlers for navigating thru catch data contents
  function getPrevCatch() {
    if (currentCatchIdx > 0) {
      setCurrentCatchIdx(currentCatchIdx - 1);
    }
  }

  function getNextCatch() {
    if (currentCatchIdx < catchData.length) {
      setCurrentCatchIdx(currentCatchIdx + 1);
    }
  }

  //? Uncomment this (and the Button below) if you want to delete
  //? ALL the contents inside the FileSystem.documentDirectory
  //! This is just a temporary workaround until we can find a way
  //! to save the catch data where the user can view them
  // async function deleteCatchData() {
  //   const contents = await FileSystem.readDirectoryAsync(
  //     FileSystem.documentDirectory,
  //   );
  //   contents.forEach(
  //     async (file) =>
  //       await FileSystem.deleteAsync(`${FileSystem.documentDirectory}${file}`),
  //   );
  //   setCatchData([]);
  // }

  async function uploadCatchData() {
    try {
      ToastAndroid.show("Uploading catch item...", ToastAndroid.SHORT);

      const { id, ...currentCatch } = catchData[currentCatchIdx];

      //  Upload catch image to Supabase storage straight from its file:// URI
      console.log("Uploading image");
      const objectPath = `latestCatch/${id}.jpg`;
      const uploadRes = await FileSystem.uploadAsync(
        `${SUPABASE_URL}/storage/v1/object/${CATCH_BUCKET}/${objectPath}`,
        catchData[currentCatchIdx].src,
        {
          httpMethod: "POST",
          uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${firebaseUser.access_token}`,
            "Content-Type": "image/jpeg",
          },
        },
      );
      //  409 = photo already uploaded by an earlier attempt that failed
      //  partway; safe to continue and (re)insert the catch record.
      if (
        (uploadRes.status < 200 || uploadRes.status >= 300) &&
        uploadRes.status !== 409
      ) {
        throw new Error(`Photo upload failed (${uploadRes.status})`);
      }

      const uploadURL = `${SUPABASE_URL}/storage/v1/object/public/${CATCH_BUCKET}/${objectPath}`;
      console.log("Image uploaded at", uploadURL);

      //  Upload catch data to the catches table.
      //! casaUid comes from the login session, NOT the QR code: old printed
      //! QR codes carry the pre-migration Firebase uid, which no longer exists.
      const toUpload = {
        id,
        species: currentCatch.species ?? null,
        byCatch: currentCatch.byCatch ?? null,
        weight: currentCatch.weight != null ? String(currentCatch.weight) : null,
        latitude: currentCatch.latitude ?? null,
        longitude: currentCatch.longitude ?? null,
        timestamp: currentCatch.timestamp ?? null,
        src: uploadURL,
        fisherUid: user.fisherUid,
        casaUid: firebaseUser.user.id,
      };

      const insertRes = await fetch(`${SUPABASE_URL}/rest/v1/catches`, {
        method: "POST",
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${firebaseUser.access_token}`,
          "Content-Type": "application/json",
          Prefer: "return=minimal",
        },
        body: JSON.stringify(toUpload),
      });
      //  409 = this catch row already exists from an earlier attempt that
      //  failed before deleting the local copy; treat as already uploaded.
      if (!insertRes.ok && insertRes.status !== 409) {
        throw new Error(`Saving catch data failed (${insertRes.status})`);
      }

      await deleteCurrentCatch(id);
      ToastAndroid.show("Catch item uploaded!", ToastAndroid.SHORT);
    } catch (err) {
      ToastAndroid.show(`Upload Error: ${err.message}`, ToastAndroid.SHORT);
      console.error(err);
    }
  }

  //* Deletes current catch item after it finishes uploading
  async function deleteCurrentCatch(id) {
    const fileDir = FileSystem.documentDirectory;
    const catchDataURI = `${fileDir}catchData.json`;

    const newCatchData = catchData.filter((item) => item.id !== id);
    if (currentCatchIdx >= newCatchData.length && currentCatchIdx > 0) {
      setCurrentCatchIdx(newCatchData.length - 1);
    }
    setCatchData(newCatchData);
    await FileSystem.writeAsStringAsync(
      catchDataURI,
      JSON.stringify(newCatchData),
    );
  }

  if (!catchData) {
    return (
      <View>
        <Text>Loading...</Text>
      </View>
    );
  }

  if (!catchData.length) {
    return (
      <View>
        <Text>catchData.json not found!</Text>
      </View>
    );
  }

  const styles = StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: "center",
      paddingHorizontal: 10,
    },
    buttonUpload: {
      alignItems: "center",
      color: "white",
      backgroundColor: "#009900",
      padding: 10,
      marginRight: 10,
      marginLeft: 10,
      marginTop: 20,
      marginBottom: 5,
      borderRadius: 10,
    },

    buttonDelete: {
      alignItems: "center",
      color: "white",
      backgroundColor: "#d11a2a",
      padding: 10,
      marginRight: 10,
      marginLeft: 10,
      marginBottom: 5,
      borderRadius: 10,
    },

    countContainer: {
      alignItems: "center",
      padding: 10,
    },
    innerText: {
      color: "white",
    },
    textSpace: {
      marginTop: 10,
      marginBottom: 10,
      marginLeft: 5,
      fontWeight: "bold",
    },
  });
  return (
    <ScrollView>
      <CatchPhotoContainer>
        <CatchPhoto source={{ uri: `${catchData[currentCatchIdx].src}` }} />
        <NavButtonContainer>
          <NavButton onPress={getPrevCatch} disabled={currentCatchIdx <= 0}>
            <MaterialCommunityIcons
              name="chevron-left"
              size={50}
              color={currentCatchIdx <= 0 ? "silver" : "white"}
            />
          </NavButton>
          <NavButton
            onPress={getNextCatch}
            disabled={currentCatchIdx >= catchData.length - 1}>
            <MaterialCommunityIcons
              name="chevron-right"
              size={50}
              color={
                currentCatchIdx >= catchData.length - 1 ? "silver" : "white"
              }
            />
          </NavButton>
        </NavButtonContainer>
      </CatchPhotoContainer>

      {/* <Button title="Upload" color="green" onPress={uploadCatchData} /> */}
      {/* <Button title="Clear Data" color="red" onPress={deleteCatchData} /> */}
      <View>
        <CatchDataItem>
          <CatchDataIcon name="fish" />
          <CatchDataText>
            Species: {catchData[currentCatchIdx].species}
          </CatchDataText>
        </CatchDataItem>
        {catchData[currentCatchIdx].species === "Others" && (
          <CatchDataItem>
            <CatchDataIcon name="fish" />
            <CatchDataText>
              Specific Species: {catchData[currentCatchIdx].byCatch}
            </CatchDataText>
          </CatchDataItem>
        )}
        <CatchDataItem>
          <CatchDataIcon name="weight-kilogram" />
          <CatchDataText>
            Weight: {catchData[currentCatchIdx].weight} kg
          </CatchDataText>
        </CatchDataItem>
        <CatchDataItem>
          <CatchDataIcon name="map-marker" />
          <CatchDataText>
            Latitude: {catchData[currentCatchIdx].latitude}
          </CatchDataText>
        </CatchDataItem>
        <CatchDataItem>
          <CatchDataIcon name="map-marker" />
          <CatchDataText>
            Longitude: {catchData[currentCatchIdx].longitude}
          </CatchDataText>
        </CatchDataItem>
        <CatchDataItem>
          <CatchDataIcon name="calendar-month-outline" />
          <CatchDataText>
            Date Caught: {formatDate(catchData[currentCatchIdx].timestamp)}
          </CatchDataText>
        </CatchDataItem>
      </View>
      <TouchableOpacity style={styles.buttonUpload} onPress={uploadCatchData}>
        <Text style={styles.innerText}> UPLOAD </Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

export default CatchDataUpload;
