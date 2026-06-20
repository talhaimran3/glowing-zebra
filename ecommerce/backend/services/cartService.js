import mongoose from "mongoose";
import Cart from "../models/Cart.js";
import Product from "../models/Product.js";

// Reusable Population String
const POPULATE_FIELDS = ["items.productId", "name price images slug stock"];

export const getUserCart = async (userId) => {
  return await Cart.findOne({ userId }).populate(...POPULATE_FIELDS);
};

export const addItemToCart = async (userId, productId, quantity) => {
  console.log("Adding item to cart:", { userId, productId, quantity });
  
  const pIdString = productId.toString();
  if (!mongoose.Types.ObjectId.isValid(pIdString)) {
    throw new Error("INVALID_PRODUCT_ID");
  }
  const pId = new mongoose.Types.ObjectId(pIdString);

  const qty = Number(quantity);
  if (isNaN(qty) || qty < 1) {
    throw new Error("INVALID_QUANTITY");
  }

  // 1. Product & Stock Validation
  const product = await Product.findById(pId).select("stock price");
  if (!product) {
    throw new Error("PRODUCT_NOT_FOUND");
  }

  if (product.stock < qty) {
    throw new Error("INSUFFICIENT_STOCK");
  }

  const costDelta = product.price * qty;

  // 2. Try updating the quantity if the product is already in the cart
  const cart = await Cart.findOneAndUpdate(
    {
      userId,
      "items.productId": pId,
    },
    {
      $inc: {
        "items.$.quantity": qty,
        totalItems: qty,
        totalAmount: costDelta,
      },
    },
    { new: true }
  );

  // FIX 1: Populate before returning existing cart updates
  if (cart) {
    return await cart.populate(...POPULATE_FIELDS);
  }

  // 3. If product wasn't in cart, push it as a new array element
  const updatedCart = await Cart.findOneAndUpdate(
    { userId },
    {
      $push: { items: { productId: pId, quantity: qty } },
      $inc: {
        totalItems: qty,
        totalAmount: costDelta,
      },
    },
    { new: true, upsert: true }
  );

  return await updatedCart.populate(...POPULATE_FIELDS);
};

export const updateItemsInCart = async (userId, productId, quantity, price) => {
  const pIdString = productId.toString();
  if (!mongoose.Types.ObjectId.isValid(pIdString)) {
    throw new Error("INVALID_PRODUCT_ID");
  }
  const pId = new mongoose.Types.ObjectId(pIdString);
  const qty = Number(quantity);
  const costDelta = price * qty;

  // 1. Try to update the item if it ALREADY exists in the cart
  const updatedCart = await Cart.findOneAndUpdate(
    { userId, "items.productId": pId },
    {
      $inc: {
        "items.$.quantity": qty,
        totalItems: qty,
        totalAmount: costDelta,
      },
    },
    { new: true }
  );

  // FIX 2: Populate before returning
  if (updatedCart) {
    return await updatedCart.populate(...POPULATE_FIELDS);
  }

  // 2. If updatedCart is null, push the new item
  const newCart = await Cart.findOneAndUpdate(
    { userId },
    {
      $push: {
        items: { productId: pId, quantity: qty },
      },
      $inc: {
        totalItems: qty,
        totalAmount: costDelta,
      },
    },
    { new: true, upsert: true }
  );

  return await newCart.populate(...POPULATE_FIELDS);
};

export const removeUserCartItem = async ({ userId, productId }) => {
  const pIdString = productId.toString();
  if (!mongoose.Types.ObjectId.isValid(pIdString)) {
    throw new Error("INVALID_PRODUCT_ID");
  }
  const pId = new mongoose.Types.ObjectId(pIdString);

  // Use the helper service to make sure we parse fields identically
  const cart = await getUserCart(userId);
  if (!cart) throw new Error("CART_NOT_FOUND");

  const item = cart.items.find((i) => {
    const currentId = i.productId._id
      ? i.productId._id.toString()
      : i.productId.toString();
    return currentId === pIdString;
  });
  if (!item) throw new Error("ITEM_NOT_FOUND");

  const product = await Product.findById(pId).select("price");
  const productPrice = product ? product.price : 0;

  const updatedCart = await Cart.findOneAndUpdate(
    { userId },
    {
      $pull: {
        items: { productId: pId },
      },
      $inc: {
        totalItems: -item.quantity,
        totalAmount: -(productPrice * item.quantity),
      },
    },
    { new: true }
  );

  // Safety fallback if document becomes completely null
  if (!updatedCart) return null;
  
  return await updatedCart.populate(...POPULATE_FIELDS);
};
